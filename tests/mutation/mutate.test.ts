import { stripTypeScriptTypes } from "node:module";
import { runInThisContext } from "node:vm";
import { describe, expect, it } from "vitest";
import { edits, instrumented, parsed, SWITCH } from "./mutate.ts";

function bugsOf(source: string) {
	return edits(parsed("sample.ts", source)).map((edit, index) => ({ id: index + 1, ...edit }));
}

/** Each bug of `source` as "what it replaces -> what it puts there". */
function changes(source: string): string[] {
	return bugsOf(source).map(({ start, end, text }) => `${source.slice(start, end)} -> ${text}`);
}

/** What `run` returns in `code`, or the error it throws, with bug `on` behind its switch. */
function ran(code: string, on = 0): string {
	const program = `((${SWITCH}) => { ${code}\nreturn JSON.stringify(run()); })((id) => id === ${on})`;
	try {
		return String(runInThisContext(program, { timeout: 1000 }));
	} catch (error) {
		return String(error);
	}
}

// Every kind of bug, nested in one another, with the shapes that are easy to break: a statement
// without a block between if and else, an arrow that returns an object, a chain that may stop
// early, a type in the middle, and parts that must run exactly once. Its loops end with any bug on.
const SAMPLE = `
interface Page { width: number; tags?: { first: string } }
let calls = 0;
const LIMITS = { low: -1, high: 10 } as const;
function next(): number { calls += 1; return calls; }
function size(page: Page | undefined, scale = 2): number {
	if (page === undefined) return LIMITS.low;
	const wide = page.width > 5 && !(page.width >= LIMITS.high) || scale < 0;
	let total = (page.width as number) * scale + next() - 1;
	if (wide) total += 3; else total -= next();
	for (let i = 0; i < 3; i++) {
		if (i % 2 === 0 || total > 100 || i === scale) continue;
		total = total / 2 + i;
	}
	while (total > 20) { total -= 7; if (next() > 50) break; }
	return total;
}
const named = (page: Page, open = true) => ({ first: page.tags?.first.at(0) ?? "none", open });
const smaller = (a: number, b: number): number => (a < b ? a : b);
function run() {
	const pages: Page[] = [{ width: 8 }, { width: 4, tags: { first: "x" } }, { width: 12 }];
	const seen: Record<string, unknown> = { gone: 1 };
	pages.forEach((page) => { seen[page.width] = size(page); });
	delete seen.gone;
	return [seen, pages.map((page) => named(page)), size(undefined), smaller(1, 2), calls];
}
`;

describe("a file with its bugs behind switches", () => {
	const bugs = bugsOf(SAMPLE);
	const copy = stripTypeScriptTypes(instrumented(SAMPLE, bugs));
	const unbroken = ran(stripTypeScriptTypes(SAMPLE));

	it("does what the file does while no bug is on", () => {
		expect(ran(copy)).toBe(unbroken);
	});

	it("does what a real edit of the file does with a bug on", () => {
		expect(bugs.length).toBeGreaterThan(70);
		const noticed = bugs.filter(({ id, start, end, text }) => {
			const by = text === "" ? "{}" : `(${text})`;
			const edited = `${SAMPLE.slice(0, start)}${by}${SAMPLE.slice(end)}`;
			const broken = ran(stripTypeScriptTypes(edited));
			expect(ran(copy, id), `${SAMPLE.slice(start, end)} -> ${text}`).toBe(broken);
			return broken !== unbroken;
		});
		expect(noticed.length).toBeGreaterThan(40);
	}, 30_000);
});

describe("the bugs of a file", () => {
	it("are the small mistakes a person makes", () => {
		expect(changes("f(a < b);")).toEqual(["f(a < b); -> ", "a < b -> a <= b", "a < b -> a >= b"]);
		expect(changes("const c = a || b || c;")).toEqual([
			"a || b || c -> (a || b) && c",
			"a || b -> a && b",
		]);
		expect(changes("const c = a ?? b;")).toEqual(["a ?? b -> a", "a ?? b -> b"]);
		expect(changes("while (x) y();")).toEqual(["x -> false", "y(); -> "]);
		expect(changes("const f = () => -g;")).toEqual(["-g -> undefined", "-g -> g"]);
	});

	it("leave out types, imports, messages and what cannot make a difference", () => {
		const nothing = [
			'import { a } from "./a.ts";',
			"type A = { b: 1; c: true };",
			"const a = b as 1 | 2;",
			"function f() { return undefined; }",
			'function f() { throw new RangeError("at most " + (1 + 2)); }',
			'console.log("total", 1 + 2);',
			'import { t } from "../text.ts"; const a = t("pages", { count: 1 });',
			'const a = "b" + c;',
			"const a = { 1: b };",
			"const { 0: a } = b;",
		];
		for (const source of nothing) expect(changes(source), source).toEqual([]);
		// Either boundary gives the smaller of the two.
		expect(changes("const c = a < b ? a : b;")).not.toContain("a < b -> a <= b");
	});
});
