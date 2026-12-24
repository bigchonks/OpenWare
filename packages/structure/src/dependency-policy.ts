import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join, relative } from "node:path";
import { parse as parseToml } from "smol-toml";
import { parse as parseYaml } from "yaml";
import { loadRegistry, type Project } from "./manifests.ts";
import { toPosix } from "./repo.ts";

export interface PolicyFinding {
	file: string;
	message: string;
}

export interface DependencyRules {
	platform_packages: string[];
	tool_dev_packages: string[];
	platform_crates: string[];
}

const DEPENDENCY_FIELDS = [
	"dependencies",
	"devDependencies",
	"peerDependencies",
	"optionalDependencies",
];
const CRATE_FIELDS = ["dependencies", "dev-dependencies", "build-dependencies"];
const EXACT_VERSION = /^\d+\.\d+\.\d+(-[0-9A-Za-z.-]+)?$/;
const EXACT_CRATE_VERSION = /^=\d+\.\d+\.\d+(-[0-9A-Za-z.-]+)?$/;
/** Manifest sections that swap the source of a crate, whatever its dependency entry pins. */
const SOURCE_OVERRIDE_SECTIONS = ["patch", "replace"];
/** Dependency keys that take a crate from a registry other than crates.io. */
const REGISTRY_KEYS = ["registry", "registry-index"];
/** The platform's crate for native tools, which they use by path. */
const NATIVE_SDK_DIR = "packages/native-sdk";
const NATIVE_SDK_CRATE = "openware-native";
/** The window of the owner's desktop programs, which the Openware app uses by path. */
const WINDOW_DIR = "apps/window";
const WINDOW_CRATE = "openware-window";
/** The Openware app. Its manifest and the window's are held to a native tool's rules. */
const OPENWARE_APP_DIR = "apps/desktop";
/** The platform's crates a manifest may take by path, and the path of each. */
type OwnCrates = Record<string, string>;

type Json = Record<string, unknown>;

const readJson = (path: string): Json => JSON.parse(readFileSync(path, "utf8")) as Json;

function subdirs(root: string, base: string): string[] {
	const dir = join(root, base);
	if (!existsSync(dir)) return [];
	return readdirSync(dir, { withFileTypes: true })
		.filter((entry) => entry.isDirectory())
		.map((entry) => join(base, entry.name));
}

function workspacePackages(root: string): string[] {
	const workspace = parseYaml(readFileSync(join(root, "pnpm-workspace.yaml"), "utf8")) as {
		packages: string[];
	};
	const dirs = workspace.packages.flatMap((pattern) =>
		pattern.endsWith("/*") ? subdirs(root, pattern.slice(0, -2)) : [pattern],
	);
	return ["", ...dirs].filter((dir) => existsSync(join(root, dir, "package.json")));
}

function dependenciesOf(manifest: Json): [field: string, name: string, spec: string][] {
	return DEPENDENCY_FIELDS.flatMap((field) =>
		Object.entries((manifest[field] ?? {}) as Record<string, string>).map(
			([name, spec]) => [field, name, spec] as [string, string, string],
		),
	);
}

function checkCatalogReferences(root: string, dir: string): PolicyFinding[] {
	const file = join(dir, "package.json");
	return dependenciesOf(readJson(join(root, file)))
		.filter(([, , spec]) => spec !== "catalog:")
		.map(([field, name, spec]) => ({
			file,
			message: `${field}.${name} is "${spec}"; use "catalog:" and pin the version in pnpm-workspace.yaml`,
		}));
}

function checkCatalog(root: string): PolicyFinding[] {
	const workspace = parseYaml(readFileSync(join(root, "pnpm-workspace.yaml"), "utf8")) as {
		catalog?: Record<string, string>;
	};
	return Object.entries(workspace.catalog ?? {})
		.filter(([, version]) => version !== "workspace:*" && !EXACT_VERSION.test(version))
		.map(([name, version]) => ({
			file: "pnpm-workspace.yaml",
			message: `catalog entry ${name} is "${version}"; pin an exact version such as 1.2.3`,
		}));
}

function checkToolPackages(
	root: string,
	toolDir: string,
	project: Project,
	rules: DependencyRules,
): PolicyFinding[] {
	const file = join(toolDir, "package.json");
	const manifest = readJson(join(root, file));
	const runtime = new Set([...rules.platform_packages, ...project.allowed_packages]);
	const dev = new Set([...runtime, ...rules.tool_dev_packages]);
	return dependenciesOf(manifest).flatMap(([field, name]) => {
		const allowed = field === "dependencies" ? runtime : dev;
		if (allowed.has(name)) return [];
		return [
			{
				file,
				message: `${name} is not allowed in ${field}; add it to allowed_packages of project ${project.id} through a package proposal`,
			},
		];
	});
}

function crateDependencies(manifest: Json): [field: string, name: string, spec: unknown][] {
	const targets = Object.values((manifest.target ?? {}) as Record<string, Json>);
	return [manifest, ...targets].flatMap((section) =>
		CRATE_FIELDS.flatMap((field) =>
			Object.entries((section[field] ?? {}) as Json).map(
				([name, spec]) => [field, name, spec] as [string, string, unknown],
			),
		),
	);
}

function checkCrate(
	root: string,
	crateDir: string,
	project: Project,
	rules: DependencyRules,
): PolicyFinding[] {
	const file = join(crateDir, "Cargo.toml");
	const manifest = parseToml(readFileSync(join(root, file), "utf8")) as Json;
	const allowed = new Set([...rules.platform_crates, ...project.allowed_packages]);
	const findings: PolicyFinding[] = [];
	if ((manifest.lints as Json | undefined)?.workspace !== true) {
		findings.push({
			file,
			message: "add [lints] workspace = true so the workspace Clippy and unsafe rules apply",
		});
	}
	for (const [field, name, spec] of crateDependencies(manifest)) {
		if ((spec as Json | null)?.workspace !== true) {
			findings.push({
				file,
				message: `${field}.${name} must be \`${name} = { workspace = true }\``,
			});
		}
		if (!allowed.has(name)) {
			findings.push({
				file,
				message: `crate ${name} is not in allowed_packages of project ${project.id}`,
			});
		}
	}
	return findings;
}

function checkWorkspaceCrates(root: string): PolicyFinding[] {
	const manifest = parseToml(readFileSync(join(root, "Cargo.toml"), "utf8")) as Json;
	const deps = ((manifest.workspace as Json | undefined)?.dependencies ?? {}) as Json;
	return Object.entries(deps).flatMap(([name, spec]) => {
		const version = typeof spec === "string" ? spec : (spec as Json).version;
		if (typeof version === "string" && EXACT_CRATE_VERSION.test(version)) return [];
		return [
			{
				file: "Cargo.toml",
				message: `workspace dependency ${name} must pin an exact version, such as "=1.2.3"`,
			},
		];
	});
}

interface NativeCrate {
	field: string;
	/** The key in the manifest, which is the name the code uses. */
	key: string;
	/** The crate's name in the registry, which `package` sets when the key renames it. */
	name: string;
	spec: Json;
}

function nativeCrates(manifest: Json): NativeCrate[] {
	return crateDependencies(manifest).map(([field, key, value]) => {
		const spec = typeof value === "string" ? { version: value } : ((value ?? {}) as Json);
		return { field, key, name: typeof spec.package === "string" ? spec.package : key, spec };
	});
}

/** What is wrong with one dependency of a native manifest, as messages. */
function nativeCrateProblems({ field, key, spec }: NativeCrate, own: OwnCrates): string[] {
	const problems = REGISTRY_KEYS.filter((source) => spec[source] !== undefined).map(
		(source) => `${field}.${key} must not set \`${source}\`: every crate comes from crates.io`,
	);
	const path = Object.hasOwn(own, key) ? own[key] : undefined;
	if (path !== undefined) {
		if (spec.path !== path || spec.version !== undefined || spec.git !== undefined) {
			problems.push(`${field}.${key} must be \`${key} = { path = "${path}" }\``);
		}
	} else if (
		typeof spec.version !== "string" ||
		!EXACT_CRATE_VERSION.test(spec.version) ||
		spec.git !== undefined ||
		spec.path !== undefined
	) {
		problems.push(
			`${field}.${key} must pin an exact version from the registry, such as "=1.2.3", without git or path`,
		);
	}
	return problems;
}

/**
 * A native manifest is its own Cargo workspace, so it cannot refer to the root's pinned versions
 * or lints: it pins each crate and forbids unsafe code itself. `own` are the platform's
 * crates it may take by path: for a tool, the one for native tools.
 */
function checkNativeManifest(file: string, manifest: Json, own: OwnCrates = {}): PolicyFinding[] {
	const messages: string[] = [];
	const lints = (manifest.lints as Json | undefined)?.rust as Json | undefined;
	if (lints?.unsafe_code !== "forbid") messages.push('add [lints.rust] unsafe_code = "forbid"');
	for (const section of SOURCE_OVERRIDE_SECTIONS) {
		if (manifest[section] !== undefined) {
			messages.push(`remove [${section}]: every crate comes from crates.io at its pinned version`);
		}
	}
	for (const crate of nativeCrates(manifest)) messages.push(...nativeCrateProblems(crate, own));
	return messages.map((message) => ({ file, message }));
}

/** A native tool's manifest lists exactly the crates in its project's allowed_packages (D49). */
function checkNativeTool(root: string, toolDir: string, project: Project): PolicyFinding[] {
	const file = join(toolDir, "Cargo.toml");
	const manifest = parseToml(readFileSync(join(root, file), "utf8")) as Json;
	const own = { [NATIVE_SDK_CRATE]: toPosix(relative(toolDir, NATIVE_SDK_DIR)) };
	const findings = checkNativeManifest(file, manifest, own);
	const used = new Set(
		nativeCrates(manifest)
			.filter(({ key }) => key !== NATIVE_SDK_CRATE)
			.map(({ name }) => name),
	);
	const allowed = new Set(project.allowed_packages);
	for (const name of used) {
		if (!allowed.has(name)) {
			findings.push({
				file,
				message: `crate ${name} is not in allowed_packages of project ${project.id}`,
			});
		}
	}
	for (const name of allowed) {
		if (!used.has(name)) {
			findings.push({
				file,
				message: `allowed_packages of project ${project.id} lists ${name}, which the manifest does not pin; pin it here or remove it from product/projects.yaml`,
			});
		}
	}
	return findings;
}

function checkNativeSdk(root: string): PolicyFinding[] {
	const file = join(NATIVE_SDK_DIR, "Cargo.toml");
	if (!existsSync(join(root, file))) return [];
	return checkNativeManifest(file, parseToml(readFileSync(join(root, file), "utf8")) as Json);
}

/** The manifests of the owner's desktop programs: the window, and the Openware app built on it. */
function checkDesktopPrograms(root: string): PolicyFinding[] {
	const sdk = { [NATIVE_SDK_CRATE]: toPosix(relative(OPENWARE_APP_DIR, NATIVE_SDK_DIR)) };
	const window = { [WINDOW_CRATE]: toPosix(relative(OPENWARE_APP_DIR, WINDOW_DIR)) };
	return [
		{ dir: WINDOW_DIR, own: sdk },
		{ dir: OPENWARE_APP_DIR, own: { ...sdk, ...window } },
	].flatMap(({ dir, own }) => {
		const file = join(dir, "Cargo.toml");
		if (!existsSync(join(root, file))) return [];
		const manifest = parseToml(readFileSync(join(root, file), "utf8")) as Json;
		return checkNativeManifest(file, manifest, own);
	});
}

/**
 * Checks that every dependency comes from the owner-pinned sets and each tool stays inside its
 * allowlist: package.json files, the Cargo workspace and its crates, and the manifests of native
 * tools, of the platform's crate for them and of the owner's desktop programs.
 */
export function checkDependencyPolicy(root: string, rules: DependencyRules): PolicyFinding[] {
	const registry = loadRegistry(root);
	const findings = [
		...checkCatalog(root),
		...checkWorkspaceCrates(root),
		...checkNativeSdk(root),
		...checkDesktopPrograms(root),
		...workspacePackages(root).flatMap((dir) => checkCatalogReferences(root, dir)),
	];
	for (const tool of registry.tools) {
		const project = registry.projects.find((candidate) => candidate.id === tool.project);
		if (project === undefined) continue;
		if (existsSync(join(root, tool.dir, "package.json")))
			findings.push(...checkToolPackages(root, tool.dir, project, rules));
		if (existsSync(join(root, tool.dir, "Cargo.toml")))
			findings.push(...checkNativeTool(root, tool.dir, project));
		for (const crate of subdirs(root, join(tool.dir, "crates"))) {
			if (existsSync(join(root, crate, "Cargo.toml")))
				findings.push(...checkCrate(root, crate, project, rules));
		}
	}
	return findings;
}
