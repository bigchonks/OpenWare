import { afterAll, describe, expect, it } from "vitest";
import { checkStructure } from "../src/check/index.ts";
import { checkSecurity } from "../src/security/index.ts";
import { cleanupRepos, exampleRepo, tool } from "./helpers.ts";

const OLD = tool("src/features/inspect/logic/old.ts");
const NEW = tool("src/features/inspect/logic/new.ts");
const LOOSE = "export function loose(value: any): number {\n\treturn Number(value);\n}\n";
const NETWORK = 'export function load(): void {\n\tvoid fetch("https://example.com");\n}\n';
const TOTAL = (name: string) =>
	`export function ${name}(files: { size: number; name: string }[]): number {
	let total = 0;
	for (const file of files) {
		if (file.name.endsWith(".tmp")) continue;
		total += file.size;
	}
	return Math.max(total, 0);
}
`;

afterAll(cleanupRepos);

describe("a check that is told which files changed", { timeout: 60_000 }, () => {
	it("judges a changed file by the rules about a single file, and no other", () => {
		const repo = exampleRepo();
		repo.write(OLD, LOOSE);
		repo.write(NEW, LOOSE.replace("loose", "looser"));
		const files = (changed?: string[]) =>
			checkStructure(repo.root, changed === undefined ? {} : { changed })
				.findings.filter(({ rule }) => rule === "no-any")
				.map(({ file }) => file);
		expect(files()).toEqual([NEW, OLD]);
		expect(files([NEW])).toEqual([NEW]);
	});

	it("finds a function that repeats one in a file that did not change, and the other way round", () => {
		const repo = exampleRepo();
		repo.write(OLD, TOTAL("sizeOf"));
		repo.write(NEW, TOTAL("sumOf"));
		const repeats = (changed: string[]) =>
			checkStructure(repo.root, { changed }).findings.filter(
				({ rule }) => rule === "reimplementation",
			);
		expect(repeats([NEW])).toHaveLength(1);
		expect(repeats([OLD])).toHaveLength(1);
		expect(repeats([])).toEqual([]);
	});

	it("still says when a change breaks an import in another file", () => {
		const repo = exampleRepo();
		repo.write(OLD, 'import { gone } from "./gone.ts";\n\nexport const kept = gone;\n');
		const { findings } = checkStructure(repo.root, { changed: [NEW] });
		expect(findings).toContainEqual(
			expect.objectContaining({ rule: "import-unresolved", file: OLD }),
		);
	});

	it("scans the changed files for what a tool may not do", () => {
		const repo = exampleRepo();
		repo.write(OLD, NETWORK);
		repo.write(NEW, NETWORK);
		const files = (changed?: string[]) =>
			checkSecurity(repo.root, changed === undefined ? {} : { changed }).findings.map(
				({ file }) => file,
			);
		expect(new Set(files())).toEqual(new Set([NEW, OLD]));
		expect(new Set(files([NEW]))).toEqual(new Set([NEW]));
	});
});
