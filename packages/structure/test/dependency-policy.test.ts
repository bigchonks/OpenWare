import { cpSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { loadStructure } from "../src/config.ts";
import { checkDependencyPolicy, type DependencyRules } from "../src/dependency-policy.ts";

const REPO = join(import.meta.dirname, "../../..");
const RULES: DependencyRules = {
	platform_packages: ["solid-js", "@suite/tool-sdk"],
	tool_dev_packages: ["vite", "vitest"],
	platform_crates: ["wasm-bindgen"],
};
const roots: string[] = [];

interface Fixture {
	catalog?: string;
	toolPackage?: object;
	crate?: string;
	workspaceCrates?: string;
}

function repo(fixture: Fixture = {}): string {
	const root = mkdtempSync(join(tmpdir(), "policy-"));
	roots.push(root);
	cpSync(join(REPO, "schemas"), join(root, "schemas"), { recursive: true });
	const write = (path: string, content: string) => {
		mkdirSync(join(root, path, ".."), { recursive: true });
		writeFileSync(join(root, path), content);
	};
	write(
		"product/projects.yaml",
		"projects:\n  - id: alpha\n    paths: [tools/alpha/**]\n    emission_share: 1\n    allowed_capabilities: []\n    allowed_packages: [pdf-lib, flate]\n    bundle_budget_kb: 100\n",
	);
	write(
		"pnpm-workspace.yaml",
		`packages:\n  - tools/*\ncatalog:\n${fixture.catalog ?? "  solid-js: 1.9.18\n  pdf-lib: 1.17.1\n"}`,
	);
	write("package.json", JSON.stringify({ name: "root", devDependencies: { vite: "catalog:" } }));
	write(
		"Cargo.toml",
		`[workspace]\n[workspace.dependencies]\n${fixture.workspaceCrates ?? 'wasm-bindgen = "=0.2.130"\n'}`,
	);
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

	it("requires exact versions for workspace crates", () => {
		expect(messages(repo({ workspaceCrates: 'wasm-bindgen = "0.2"\n' }))[0]).toMatch(
			/must pin an exact version/,
		);
	});
});
