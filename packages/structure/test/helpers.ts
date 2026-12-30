import {
	appendFileSync,
	cpSync,
	mkdirSync,
	mkdtempSync,
	readFileSync,
	rmSync,
	writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { expect } from "vitest";
import { checkStructure, type Finding } from "../src/check/index.ts";
import { checkSecurity } from "../src/security/index.ts";

export const REPO = join(import.meta.dirname, "../../..");
export const TOOL = "tools/example";

/** What a temporary repository holds, by where it is here. */
const COPIED = {
	"structure.yaml": "structure.yaml",
	"tests/practice/projects.yaml": "product/projects.yaml",
	schemas: "schemas",
	"tests/example": TOOL,
};
const SKIPPED = /\/(node_modules|dist|target|pkg|\.turbo)$/;

export interface Repo {
	root: string;
	write(path: string, content: string): void;
	read(path: string): string;
	edit(path: string, change: (text: string) => string): void;
	remove(path: string): void;
	findings(): Finding[];
	security(): Finding[];
}

const roots: string[] = [];

/** A temporary repository holding structure.yaml, the projects and a copy of the example tool. */
export function exampleRepo(): Repo {
	const root = mkdtempSync(join(tmpdir(), "structure-"));
	roots.push(root);
	for (const [from, to] of Object.entries(COPIED)) {
		cpSync(join(REPO, from), join(root, to), {
			recursive: true,
			filter: (source) => !SKIPPED.test(source),
		});
	}
	const at = (path: string) => join(root, path);
	// The products after the apps the tests work on, as one list.
	const products = readFileSync(join(REPO, "product/projects.yaml"), "utf8");
	appendFileSync(at("product/projects.yaml"), products.slice(products.indexOf("  - id:")));
	const repo: Repo = {
		root,
		write(path, content) {
			mkdirSync(dirname(at(path)), { recursive: true });
			writeFileSync(at(path), content);
		},
		read: (path) => readFileSync(at(path), "utf8"),
		edit: (path, change) => repo.write(path, change(repo.read(path))),
		remove: (path) => rmSync(at(path), { recursive: true }),
		findings: () => checkStructure(root).findings,
		security: () => checkSecurity(root).findings,
	};
	return repo;
}

export function cleanupRepos(): void {
	for (const root of roots.splice(0)) rmSync(root, { recursive: true, force: true });
}

/** A file path inside the example tool. */
export function tool(path: string): string {
	return `${TOOL}/${path}`;
}

/** One deliberately misplaced change and the rule that must reject it. */
export interface MisplacedChange {
	name: string;
	rule: string;
	file: string;
	message?: RegExp;
	apply: (repo: Repo) => void;
}

export function findingsAfter(change: MisplacedChange): Finding[] {
	const repo = exampleRepo();
	change.apply(repo);
	return repo.findings();
}

/** A matcher for the finding `change` must produce. */
export function expected(change: MisplacedChange): unknown {
	return expect.objectContaining({
		rule: change.rule,
		file: change.file,
		message:
			change.message === undefined ? expect.any(String) : expect.stringMatching(change.message),
	});
}
