import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { parse as parseToml } from "smol-toml";
import { parse as parseYaml } from "yaml";
import { loadRegistry, type Project } from "./manifests.ts";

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
		if (typeof version === "string" && /^=\d+\.\d+\.\d+/.test(version)) return [];
		return [
			{
				file: "Cargo.toml",
				message: `workspace dependency ${name} must pin an exact version, such as "=1.2.3"`,
			},
		];
	});
}

/** Checks that every dependency comes from the owner-pinned sets and each tool stays inside its allowlist. */
export function checkDependencyPolicy(root: string, rules: DependencyRules): PolicyFinding[] {
	const registry = loadRegistry(root);
	const findings = [
		...checkCatalog(root),
		...checkWorkspaceCrates(root),
		...workspacePackages(root).flatMap((dir) => checkCatalogReferences(root, dir)),
	];
	for (const tool of registry.tools) {
		const project = registry.projects.find((candidate) => candidate.id === tool.project);
		if (project === undefined) continue;
		if (existsSync(join(root, tool.dir, "package.json")))
			findings.push(...checkToolPackages(root, tool.dir, project, rules));
		for (const crate of subdirs(root, join(tool.dir, "crates"))) {
			if (existsSync(join(root, crate, "Cargo.toml")))
				findings.push(...checkCrate(root, crate, project, rules));
		}
	}
	return findings;
}
