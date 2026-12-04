import { spawnSync } from "node:child_process";
import { join } from "node:path";
import { afterAll, describe, expect, it } from "vitest";
import { parse } from "yaml";
import { checkStructure } from "../src/check/index.ts";
import { cleanupRepos, exampleRepo, type Repo, tool } from "./helpers.ts";

const CLI = join(import.meta.dirname, "../src/cli.ts");
const COMBINE = tool("src/features/inspect/logic/combine.ts");
const WIDE = "(a: number, b: number, c: number, d: number, e: number)";

/** A logic file with two functions over the params limit, like code written before a rule tightened. */
function oldCode(repo: Repo): void {
	repo.write(
		COMBINE,
		`function add${WIDE}: number {\n\treturn a + b + c + d + e;\n}\n\nexport function combine${WIDE}: number {\n\treturn add(a, b, c, d, e);\n}\n`,
	);
}

function baseline(repo: Repo, count: number): void {
	repo.write(
		"structure-baseline.yaml",
		`# Accepted findings.\nentries:\n  - { rule: params, file: ${COMBINE}, count: ${count} }\n`,
	);
}

afterAll(cleanupRepos);

describe("the structure baseline", () => {
	it("accepts the findings it lists", () => {
		const repo = exampleRepo();
		oldCode(repo);
		baseline(repo, 2);
		expect(checkStructure(repo.root)).toMatchObject({ findings: [], baselined: 2 });
	});

	it("reports findings beyond the listed count", () => {
		const repo = exampleRepo();
		oldCode(repo);
		baseline(repo, 1);
		const result = checkStructure(repo.root);
		expect(result.baselined).toBe(1);
		expect(result.findings).toEqual([expect.objectContaining({ rule: "params", file: COMBINE })]);
	});

	it("counts findings again in changed files", () => {
		const repo = exampleRepo();
		oldCode(repo);
		baseline(repo, 2);
		const result = checkStructure(repo.root, { changed: [COMBINE] });
		expect(result.baselined).toBe(0);
		expect(result.findings).toHaveLength(2);
	});

	it("is ignored when switched off", () => {
		const repo = exampleRepo();
		oldCode(repo);
		baseline(repo, 2);
		expect(checkStructure(repo.root, { baseline: false }).findings).toHaveLength(2);
	});
});

describe("the baseline on the command line", { timeout: 60_000 }, () => {
	const openware = (cwd: string, ...args: string[]) =>
		spawnSync(process.execPath, [CLI, ...args], { cwd, encoding: "utf8" });

	it("writes the current findings and accepts them afterwards", () => {
		const repo = exampleRepo();
		oldCode(repo);
		expect(openware(repo.root, "check").status).toBe(1);
		const written = openware(repo.root, "baseline", "write");
		expect(written.stdout).toContain("Wrote 1 entry (2 findings) to structure-baseline.yaml.");
		expect(parse(repo.read("structure-baseline.yaml"))).toEqual({
			entries: [{ rule: "params", file: COMBINE, count: 2 }],
		});
		const check = openware(repo.root, "check", "--json");
		expect(check.status).toBe(0);
		expect(JSON.parse(check.stdout)).toMatchObject({ findings: [], baselined: 2 });
		expect(openware(repo.root, "check").stdout).toContain(
			"2 findings accepted by structure-baseline.yaml.",
		);
		expect(openware(repo.root, "check", "--no-baseline").status).toBe(1);
	});

	it("reads changed paths from --changed", () => {
		const repo = exampleRepo();
		oldCode(repo);
		baseline(repo, 2);
		repo.write("changed.txt", `./${COMBINE}\n\n${tool("src/main.tsx")}\n`);
		const result = openware(repo.root, "check", "--json", "--changed", "changed.txt");
		expect(result.status).toBe(1);
		expect(JSON.parse(result.stdout)).toMatchObject({ baselined: 0 });
		expect(openware(repo.root, "check", "--changed", "missing.txt").status).toBe(2);
	});

	it("exits 2 on an invalid baseline file", () => {
		const repo = exampleRepo();
		repo.write("structure-baseline.yaml", `entries:\n  - { rule: params, file: ${COMBINE} }\n`);
		const result = openware(repo.root, "check");
		expect(result.status).toBe(2);
		expect(result.stderr).toContain("Invalid structure-baseline.yaml");
	});
});
