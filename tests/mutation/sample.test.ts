import { readFileSync } from "node:fs";
import { join } from "node:path";
import { expect, it } from "vitest";
import type { Mutant } from "./backend.ts";
import { type Project, partOf } from "./project.ts";
import { markdown, reportOf } from "./report.ts";
import { shardOf, spread } from "./sample.ts";
import { changedChild, changedSupport } from "./support.ts";
import { filesFor } from "./trial.ts";

const items = [
	...Array.from({ length: 50 }, (_, index) => `large ${index}`),
	...Array.from({ length: 3 }, (_, index) => `small ${index}`),
	...Array.from({ length: 10 }, (_, index) => `middle ${index}`),
];
const part = (item: string) => item.split(" ")[0] ?? "";

it("spreads a sample evenly over the parts, the same way for the same seed", () => {
	const order = spread(items, part, "openware");
	expect([...order].sort()).toEqual([...items].sort());
	const first = Object.groupBy(order.slice(0, 9), part);
	expect(Object.values(first).map((own) => own?.length)).toEqual([3, 3, 3]);
	expect(spread(items, part, "openware")).toEqual(order);
	expect(spread(items, part, "another")).not.toEqual(order);
});

it("gives every bug of a sample to one shard", () => {
	const shards = [1, 2, 3].map((index) => shardOf(items, index, 3));
	expect(shards.flat().sort()).toEqual([...items].sort());
	expect(shards.map((shard) => shard.length)).toEqual([21, 21, 21]);
});

const project: Project = {
	id: "press",
	native: false,
	tool: "tools/press",
	validation: ["tests/validation/press"],
	features: { find: "press.find" },
};

it("knows a file's feature, or the shared code it is in", () => {
	const parts = [
		"features/find/logic/match.ts",
		"features/new/state.ts",
		"model/undo.ts",
		"headless.ts",
	];
	expect(parts.map((file) => partOf(project, `tools/press/src/${file}`))).toEqual([
		"press.find",
		"src/features/new",
		"src/model",
		"src/headless.ts",
	]);
});

function mutant(id: number, file: string): Mutant {
	const place = { file: `tools/press/src/${file}`, line: 3, column: 5, start: 0, end: 5 };
	return { id, kind: "comparison reversed", ...place, original: "a < b", text: "a >= b" };
}

const file = (name: string, seconds: number, reaches: number[], passing = ["a test"]) => ({
	file: `tests/validation/press/${name}.test.ts`,
	passing,
	failing: ["press.broken"],
	seconds,
	reaches,
});

it("runs the test files that reach a bug, its own feature's first and then the quickest", () => {
	const files = [
		file("undo", 5, [1, 2]),
		file("save", 2, [1]),
		file("find", 9, [1]),
		file("zoom", 1, [2]),
		file("broken", 1, [1], []),
	];
	const names = filesFor(mutant(1, "features/find/state.ts"), files).map((each) => each.file);
	expect(names).toEqual([
		"tests/validation/press/find.test.ts",
		"tests/validation/press/save.test.ts",
		"tests/validation/press/undo.test.ts",
	]);
});

it("reports what was caught, what survived and what was not tried", () => {
	const mutants = [1, 2, 3, 4, 5].map((id) =>
		mutant(id, id < 4 ? "features/find/state.ts" : "model/a.ts"),
	);
	const files = [file("find", 1, [1, 2, 3, 4])];
	const by = { file: files[0]?.file ?? "", test: "press.find.next", message: "expected 1" };
	const report = reportOf(
		{
			project: "press",
			repository: "repo.git",
			commit: "abc",
			seed: "openware",
			partOf: (path) => partOf(project, path),
		},
		{ mutants, files },
		[
			{ id: 1, status: "caught", by, ran: [], seconds: 1 },
			{ id: 2, status: "time limit", by, ran: [], seconds: 1 },
			{ id: 3, status: "survived", ran: ["tests/validation/press/find.test.ts"], seconds: 1 },
		],
	);
	expect(report.total).toMatchObject({
		tried: 3,
		caught: 2,
		byTimeLimit: 1,
		survived: 1,
		notReached: 1,
	});
	expect([report.leftOut, report.parts["src/model"]?.share]).toEqual([1, null]);
	expect(report.survivors.map(({ id, part: own }) => [id, own])).toEqual([[3, "press.find"]]);
	expect(markdown(report)).toContain("**2 of the 3 bugs tried were caught (67%)**");
	expect(markdown(report)).toContain("tools/press/src/features/find/state.ts:3:5");
});

it("changes the test support as it is now", () => {
	const harness = join(import.meta.dirname, "../harness");
	const support = readFileSync(join(harness, "validation.ts"), "utf8");
	const changed = changedSupport(support, "/work/state");
	expect(changed).toContain('"OPENWARE_MUTANT"');
	expect(changed).toContain('"--allow-fs-write=" + "/work/state"');
	expect(changed).toContain("OPENWARE_TEST_TIMEOUT");
	expect(changed).toContain("function endProcess()");
	expect(changed).toContain("browserProcess(memory = 1536)");
	expect(changedChild(readFileSync(join(harness, "headless-child.ts"), "utf8"))).toContain(
		"flushCompileCache",
	);
	expect(() => changedSupport("", "/work/state")).toThrow("update support.ts");
});
