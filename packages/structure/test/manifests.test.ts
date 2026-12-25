import { cpSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { loadRegistry, ManifestError } from "../src/manifests.ts";

const REPO = join(import.meta.dirname, "../../..");
const roots: string[] = [];

const PROJECT = `
  - id: alpha
    paths: [tools/alpha/**]
    emission_share: 1
    allowed_capabilities: [files.open, ui.toast]
    allowed_packages: []
`;

function repo(projects: string, tools: Record<string, string>): string {
	const root = mkdtempSync(join(tmpdir(), "manifests-"));
	roots.push(root);
	cpSync(join(REPO, "schemas"), join(root, "schemas"), { recursive: true });
	mkdirSync(join(root, "product"));
	writeFileSync(join(root, "product/projects.yaml"), `projects:${projects}`);
	for (const [dir, manifest] of Object.entries(tools)) {
		mkdirSync(join(root, "tools", dir), { recursive: true });
		writeFileSync(join(root, "tools", dir, "tool.yaml"), manifest);
	}
	return root;
}

function problemsOf(root: string): string[] {
	try {
		loadRegistry(root);
		return [];
	} catch (error) {
		if (error instanceof ManifestError) return error.problems;
		throw error;
	}
}

afterEach(() => {
	for (const root of roots.splice(0)) rmSync(root, { recursive: true, force: true });
});

describe("loadRegistry", () => {
	it("loads the repository's own manifests", () => {
		const registry = loadRegistry(REPO);
		expect(registry.projects.map((project) => project.id)).toContain("pdf-toolkit");
	});

	it("refuses a tool that takes an id reserved for the platform", () => {
		const projects = PROJECT.replaceAll("alpha", "openware");
		const root = repo(projects, { openware: "id: openware\nname: Openware\ncapabilities: []\n" });
		expect(problemsOf(root)).toEqual([
			'tools/openware/tool.yaml: id "openware" is reserved for the platform',
		]);
	});

	it("registers a valid tool with its project", () => {
		const root = repo(PROJECT, {
			alpha: "id: alpha\nname: Alpha\ncapabilities: [files.open]\ntelemetry_events: [opened]\n",
		});
		expect(loadRegistry(root).tools).toEqual([
			{
				id: "alpha",
				name: "Alpha",
				description: "",
				project: "alpha",
				capabilities: ["files.open"],
				telemetryEvents: ["opened"],
				opens: [],
				dir: "tools/alpha",
			},
		]);
	});

	it("takes the project's description before the manifest's", () => {
		const tools = {
			alpha: "id: alpha\nname: Alpha\ndescription: From the tool\ncapabilities: []\n",
		};
		const described = PROJECT.replace("paths:", "description: From the owner\n    paths:");
		expect(loadRegistry(repo(PROJECT, tools)).tools[0]?.description).toBe("From the tool");
		expect(loadRegistry(repo(described, tools)).tools[0]?.description).toBe("From the owner");
	});

	it("registers the file name extensions a tool opens", () => {
		const root = repo(PROJECT, {
			alpha: 'id: alpha\nname: Alpha\ncapabilities: []\nopens: [".wav", ".mp3", ".7z"]\n',
		});
		expect(loadRegistry(root).tools[0]?.opens).toEqual([".wav", ".mp3", ".7z"]);
	});

	it("rejects a list of opened files that is empty, repeats or holds no extensions", () => {
		const manifest = (opens: string) => ({
			alpha: `id: alpha\nname: Alpha\ncapabilities: []\nopens: ${opens}\n`,
		});
		const problems = (opens: string) => problemsOf(repo(PROJECT, manifest(opens)));
		expect(problems("[]")).toEqual([
			"tools/alpha/tool.yaml/opens: must NOT have fewer than 1 items",
		]);
		expect(problems('[".wav", ".wav"]')[0]).toMatch(
			/^tools\/alpha\/tool\.yaml\/opens: must NOT have duplicate items/,
		);
		for (const wrong of ['"wav"', '".WAV"', '"audio/*"', '"."', '".tar.gz"', '".abcdefghijk"'])
			expect(problems(`[${wrong}]`)).toEqual([
				'tools/alpha/tool.yaml/opens/0: must match pattern "^\\.[a-z0-9]{1,10}$"',
			]);
		expect(problems('".wav"')).toEqual(["tools/alpha/tool.yaml/opens: must be array"]);
	});

	it("rejects a capability the project does not allow", () => {
		const root = repo(PROJECT, { alpha: "id: alpha\nname: Alpha\ncapabilities: [cloud.save]\n" });
		expect(problemsOf(root)).toEqual([
			"tools/alpha/tool.yaml: cloud.save is not in allowed_capabilities of project alpha",
		]);
	});

	it("rejects unknown capabilities and fields", () => {
		const root = repo(PROJECT, {
			alpha: "id: alpha\nname: Alpha\ncapabilities: [net.fetch]\nextra: 1\n",
		});
		const problems = problemsOf(root);
		expect(problems.some((problem) => problem.includes("/capabilities/0"))).toBe(true);
		expect(problems.some((problem) => problem.includes("additional properties"))).toBe(true);
	});

	it("rejects an id that differs from the directory", () => {
		const root = repo(PROJECT, { alpha: "id: beta\nname: Alpha\ncapabilities: []\n" });
		expect(problemsOf(root)[0]).toMatch(/must equal the directory name/);
	});

	it("rejects a tool no project owns", () => {
		const root = repo(PROJECT, { orphan: "id: orphan\nname: Orphan\ncapabilities: []\n" });
		expect(problemsOf(root)[0]).toMatch(/no project in projects.yaml owns tools\/orphan/);
	});

	it("rejects shares that do not sum to 1, duplicate ids and shared paths", () => {
		const root = repo(
			`${PROJECT}${PROJECT.replace("emission_share: 1", "emission_share: 0.5")}`,
			{},
		);
		const problems = problemsOf(root);
		expect(problems).toContain('projects.yaml: duplicate project id "alpha"');
		expect(problems).toContain("projects.yaml: tools/alpha/** is owned by both alpha and alpha");
		expect(problems).toContain("projects.yaml: emission shares sum to 1.5, expected 1");
	});

	it("rejects project paths outside tools/", () => {
		const root = repo(PROJECT.replace("tools/alpha/**", "apps/shell/**"), {});
		expect(problemsOf(root)[0]).toMatch(/paths\/0/);
	});
});
