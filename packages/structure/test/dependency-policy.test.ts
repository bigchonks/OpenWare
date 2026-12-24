import { cpSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { loadStructure } from "../src/config.ts";
import { checkDependencyPolicy, type DependencyRules } from "../src/dependency-policy.ts";

const REPO = join(import.meta.dirname, "../../..");
const RULES: DependencyRules = {
	platform_packages: ["solid-js", "@openware/tool-sdk"],
	tool_dev_packages: ["vite", "vitest"],
	platform_crates: ["wasm-bindgen"],
};
const PROJECTS =
	"projects:\n  - id: alpha\n    paths: [tools/alpha/**]\n    emission_share: 1\n    allowed_capabilities: []\n    allowed_packages: [pdf-lib, flate]\n";
const roots: string[] = [];

interface Fixture {
	catalog?: string;
	toolPackage?: object;
	crate?: string;
	workspaceCrates?: string;
	/** Cargo.toml of the native tool beta, whose project allows hound and cpal. */
	nativeTool?: string;
	nativeSdk?: string;
	/** Cargo.toml of the Openware app in apps/desktop. */
	openwareApp?: string;
}

const NATIVE_LINTS = '[lints.rust]\nunsafe_code = "forbid"\n';
const NATIVE_SDK = `[package]\nname = "openware-native"\n\n[dependencies]\nsha2 = "=0.11.1"\n\n${NATIVE_LINTS}`;
const nativeTool = (dependencies: string, lints = NATIVE_LINTS) =>
	`[package]\nname = "beta"\n\n[workspace]\n\n[dependencies]\nopenware-native = { path = "../../packages/native-sdk" }\n${dependencies}\n${lints}`;
const NATIVE_TOOL = nativeTool(
	'hound = "=3.5.1"\n\n[target.\'cfg(target_os = "linux")\'.dependencies]\ncpal = { version = "=0.18.2", default-features = false }\n',
);

function repo(fixture: Fixture = {}): string {
	const root = mkdtempSync(join(tmpdir(), "policy-"));
	roots.push(root);
	cpSync(join(REPO, "schemas"), join(root, "schemas"), { recursive: true });
	const write = (path: string, content: string) => {
		mkdirSync(join(root, path, ".."), { recursive: true });
		writeFileSync(join(root, path), content);
	};
	write("product/projects.yaml", PROJECTS);
	write(
		"pnpm-workspace.yaml",
		`packages:\n  - tools/*\ncatalog:\n${fixture.catalog ?? "  solid-js: 1.9.18\n  pdf-lib: 1.17.1\n"}`,
	);
	write("package.json", JSON.stringify({ name: "root", devDependencies: { vite: "catalog:" } }));
	write(
		"Cargo.toml",
		`[workspace]\n[workspace.dependencies]\n${fixture.workspaceCrates ?? 'wasm-bindgen = "=0.2.130"\n'}`,
	);
	if (fixture.nativeTool !== undefined) {
		write(
			"product/projects.yaml",
			`${PROJECTS}  - id: beta\n    kind: native\n    paths: [tools/beta/**]\n    emission_share: 0\n    allowed_capabilities: []\n    allowed_packages: [hound, cpal]\n`,
		);
		write("tools/beta/tool.yaml", "id: beta\nname: Beta\ncapabilities: []\n");
		write("tools/beta/Cargo.toml", fixture.nativeTool);
	}
	if (fixture.nativeSdk !== undefined) write("packages/native-sdk/Cargo.toml", fixture.nativeSdk);
	if (fixture.openwareApp !== undefined) write("apps/desktop/Cargo.toml", fixture.openwareApp);
	write("tools/alpha/tool.yaml", "id: alpha\nname: Alpha\ncapabilities: []\n");
	write(
		"tools/alpha/package.json",
		JSON.stringify(
			fixture.toolPackage ?? { dependencies: { "solid-js": "catalog:", "pdf-lib": "catalog:" } },
		),
	);
	write(
		"tools/alpha/crates/core/Cargo.toml",
		fixture.crate ??
			'[package]\nname = "core"\n\n[dependencies]\nwasm-bindgen = { workspace = true }\n\n[lints]\nworkspace = true\n',
	);
	return root;
}

const messages = (root: string) =>
	checkDependencyPolicy(root, RULES).map((finding) => finding.message);

afterEach(() => {
	for (const root of roots.splice(0)) rmSync(root, { recursive: true, force: true });
});

describe("checkDependencyPolicy", () => {
	it("accepts the repository itself with the rules in structure.yaml", () => {
		const structure = loadStructure(REPO);
		const rules = {
			platform_packages: structure.platformPackages,
			tool_dev_packages: structure.dependencies.toolDevPackages,
			platform_crates: structure.dependencies.platformCrates,
		};
		expect(checkDependencyPolicy(REPO, rules)).toEqual([]);
	});

	it("accepts a compliant fixture", () => {
		expect(messages(repo())).toEqual([]);
	});

	it("rejects versions written in package.json", () => {
		const root = repo({ toolPackage: { dependencies: { "solid-js": "^1.9.0" } } });
		expect(messages(root)).toEqual([
			'dependencies.solid-js is "^1.9.0"; use "catalog:" and pin the version in pnpm-workspace.yaml',
		]);
	});

	it("rejects catalog ranges", () => {
		expect(messages(repo({ catalog: "  solid-js: ^1.9.18\n" }))[0]).toMatch(
			/catalog entry solid-js is "\^1.9.18"/,
		);
	});

	it("rejects packages outside the project's allowlist", () => {
		const root = repo({ toolPackage: { dependencies: { lodash: "catalog:" } } });
		expect(messages(root)[0]).toMatch(
			/lodash is not allowed in dependencies; add it to allowed_packages of project alpha/,
		);
	});

	it("keeps build tooling out of runtime dependencies", () => {
		const root = repo({
			toolPackage: { dependencies: { vite: "catalog:" }, devDependencies: { vitest: "catalog:" } },
		});
		expect(messages(root)).toEqual([expect.stringMatching(/vite is not allowed in dependencies/)]);
	});

	it("requires crates to use workspace dependencies from the allowlist", () => {
		const crate =
			'[package]\nname = "core"\n\n[dependencies]\nserde = "1"\n\n[lints]\nworkspace = true\n';
		expect(messages(repo({ crate }))).toEqual([
			"dependencies.serde must be `serde = { workspace = true }`",
			"crate serde is not in allowed_packages of project alpha",
		]);
	});

	it("checks target-specific crate dependencies", () => {
		const crate =
			"[package]\nname = \"core\"\n\n[target.'cfg(unix)'.dependencies]\nlibc = { workspace = true }\n\n[lints]\nworkspace = true\n";
		expect(messages(repo({ crate }))).toEqual([
			"crate libc is not in allowed_packages of project alpha",
		]);
	});

	it("requires workspace lints in every crate", () => {
		const crate = '[package]\nname = "core"\n';
		expect(messages(repo({ crate }))[0]).toMatch(/\[lints\] workspace = true/);
	});

	it.each(["0.2", "=0.2.130, <1"])(
		"requires exact versions for workspace crates: %s",
		(version) => {
			expect(messages(repo({ workspaceCrates: `wasm-bindgen = "${version}"\n` }))).toEqual([
				'workspace dependency wasm-bindgen must pin an exact version, such as "=1.2.3"',
			]);
		},
	);

	it("accepts a native tool that pins the crates its project allows", () => {
		expect(messages(repo({ nativeTool: NATIVE_TOOL, nativeSdk: NATIVE_SDK }))).toEqual([]);
	});

	it.each([
		['cpal = "0.18"', "dependencies.cpal"],
		['cpal = "=0.18.2, <1"', "dependencies.cpal"],
		['cpal = { version = "=0.18.2", git = "https://example.com/cpal" }', "dependencies.cpal"],
		['cpal = { git = "https://example.com/cpal" }', "dependencies.cpal"],
		['cpal = { path = "../cpal" }', "dependencies.cpal"],
		["cpal = { workspace = true }", "dependencies.cpal"],
		['\n[build-dependencies]\ncpal = "1"', "build-dependencies.cpal"],
	])("requires a native tool to pin each crate: %s", (dependency, name) => {
		const root = repo({ nativeTool: nativeTool(`hound = "=3.5.1"\n${dependency}\n`) });
		expect(messages(root)).toEqual([
			`${name} must pin an exact version from the registry, such as "=1.2.3", without git or path`,
		]);
	});

	it.each([
		['[patch.crates-io]\nhound = { git = "https://example.com/hound" }\n', "patch"],
		['[replace]\n"hound:3.5.1" = { path = "../hound" }\n', "replace"],
	])("refuses a native manifest that swaps the source of a crate: %s", (section, name) => {
		const root = repo({ nativeTool: `${NATIVE_TOOL}\n${section}` });
		expect(messages(root)).toEqual([
			`remove [${name}]: every crate comes from crates.io at its pinned version`,
		]);
	});

	it.each([
		['registry = "mirror"', "registry"],
		['registry-index = "https://example.com/index"', "registry-index"],
	])("refuses a native crate from another registry: %s", (source, name) => {
		const root = repo({
			nativeTool: nativeTool(`hound = "=3.5.1"\ncpal = { version = "=0.18.2", ${source} }\n`),
		});
		expect(messages(root)).toEqual([
			`dependencies.cpal must not set \`${name}\`: every crate comes from crates.io`,
		]);
	});

	it("keeps a native tool's crates equal to its project's allowlist", () => {
		const root = repo({
			nativeTool: nativeTool(
				'hound = "=3.5.1"\nrodio = "=0.20.1"\nwav = { package = "riff", version = "=1.0.0" }\n',
			),
		});
		expect(messages(root)).toEqual([
			"crate rodio is not in allowed_packages of project beta",
			"crate riff is not in allowed_packages of project beta",
			"allowed_packages of project beta lists cpal, which the manifest does not pin; pin it here or remove it from product/projects.yaml",
		]);
	});

	it("lets a native tool use the platform's crate only by its path", () => {
		const manifest = NATIVE_TOOL.replace('{ path = "../../packages/native-sdk" }', '"=0.1.0"');
		expect(messages(repo({ nativeTool: manifest }))).toEqual([
			'dependencies.openware-native must be `openware-native = { path = "../../packages/native-sdk" }`',
		]);
	});

	it("requires native manifests to forbid unsafe code", () => {
		const root = repo({
			nativeTool: NATIVE_TOOL.replace(NATIVE_LINTS, ""),
			nativeSdk: NATIVE_SDK.replace('"forbid"', '"deny"'),
		});
		expect(checkDependencyPolicy(root, RULES)).toEqual([
			{
				file: "packages/native-sdk/Cargo.toml",
				message: 'add [lints.rust] unsafe_code = "forbid"',
			},
			{ file: "tools/beta/Cargo.toml", message: 'add [lints.rust] unsafe_code = "forbid"' },
		]);
	});

	it("requires the platform's native crate to pin each crate", () => {
		const nativeSdk = NATIVE_SDK.replace('"=0.11.1"', '{ version = "0.11", features = ["std"] }');
		expect(checkDependencyPolicy(repo({ nativeSdk }), RULES)).toEqual([
			{
				file: "packages/native-sdk/Cargo.toml",
				message:
					'dependencies.sha2 must pin an exact version from the registry, such as "=1.2.3", without git or path',
			},
		]);
	});

	it("holds the Openware app's manifest to a native tool's rules, without an allowlist", () => {
		const openwareApp = nativeTool('eframe = "=0.37.0"\n\n[dev-dependencies]\nsha2 = "=0.11.1"\n');
		expect(checkDependencyPolicy(repo({ openwareApp }), RULES)).toEqual([]);
		const loose = openwareApp.replace('"=0.37.0"', '"0.37"').replace(NATIVE_LINTS, "");
		const found = checkDependencyPolicy(repo({ openwareApp: loose }), RULES);
		expect(found.map((finding) => finding.file)).toEqual(Array(2).fill("apps/desktop/Cargo.toml"));
		expect(found.map((finding) => finding.message).sort()).toEqual([
			'add [lints.rust] unsafe_code = "forbid"',
			'dependencies.eframe must pin an exact version from the registry, such as "=1.2.3", without git or path',
		]);
	});

	it("lets the Openware app alone take the desktop window by its path", () => {
		const line = 'openware-window = { path = "../window" }';
		expect(checkDependencyPolicy(repo({ openwareApp: nativeTool(line) }), RULES)).toEqual([]);
		const elsewhere = nativeTool('openware-window = { path = "../../../window" }');
		expect(checkDependencyPolicy(repo({ openwareApp: elsewhere }), RULES)).toEqual([
			{
				file: "apps/desktop/Cargo.toml",
				message: `dependencies.openware-window must be \`${line}\``,
			},
		]);
	});
});
