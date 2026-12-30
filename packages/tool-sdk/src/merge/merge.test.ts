import { describe, expect, it } from "vitest";
import type { JsonValue } from "../types.ts";
import { mergeStates } from "./index.ts";
import { mergeWords } from "./words.ts";
import { mergeXml, parseXml } from "./xml.ts";

const p = (...runs: string[]) =>
	`<w:p>${runs.map((run) => `<w:r><w:t>${run}</w:t></w:r>`).join("")}</w:p>`;
const body = (...paragraphs: string[]) =>
	`<?xml version="1.0"?>\n<w:document xmlns:w="w"><w:body>${paragraphs.join("")}</w:body></w:document>`;

describe("words", () => {
	it.each([
		["one two three", "ONE two three", "one two THREE", "ONE two THREE"],
		["one two", "one two mine", "one two theirs", "one two theirs mine"],
		["the red car", "the blue car", "the green car", "the blue car"],
		["the red car", "the car", "the red fast car", "the fast car"],
		["", "mine", "theirs", "theirsmine"],
		["same", "changed", "changed", "changed"],
		["eggs milk", "", "bread eggs milk", "bread "],
		["see temi", "see teami", "see temil", "see teamil"],
		["10", "15", "20", "15"],
		["a b", "a b c d", "a b c e", "a b c e c d"],
		["a b c", "a c", "a c d", "a c d"],
	])("%s: %s and %s", (base, mine, theirs, merged) => {
		expect(mergeWords(base, mine, theirs)).toBe(merged);
	});
});

describe("XML", () => {
	const base = body(p("First"), p("Second one"), p("Third"));

	it("keeps both people's paragraphs", () => {
		const mine = body(p("First"), p("Second one"), p("Third and more"));
		const theirs = body(p("Before"), p("First"), p("Second 1"), p("Third"));
		expect(mergeXml(base, mine, theirs)).toBe(
			body(p("Before"), p("First"), p("Second 1"), p("Third and more")),
		);
	});

	it("merges two changes in one paragraph, and one that is split in two", () => {
		expect(
			mergeXml(base, body(p("First"), p("The second one"), p("Third")), base.replace("one", "1")),
		).toBe(body(p("First"), p("The second 1"), p("Third")));
		expect(
			mergeXml(
				base,
				body(p("First"), p("Second"), p("one"), p("Third")),
				body(p("First!"), p("Second one"), p("Third")),
			),
		).toBe(body(p("First!"), p("Second"), p("one"), p("Third")));
	});

	it("moves a shape one way and another the other, by their ids", () => {
		const shape = (id: number, x: number, y: number, name = "Box") =>
			`<p:sp><p:nvSpPr><p:cNvPr id="${id}" name="${name}"/></p:nvSpPr><a:off x="${x}" y="${y}"/></p:sp>`;
		const slide = (...shapes: string[]) => `<p:sld><p:spTree>${shapes.join("")}</p:spTree></p:sld>`;
		const was = slide(shape(2, 0, 0), shape(3, 0, 0));
		expect(
			mergeXml(
				was,
				slide(shape(2, 5, 0), shape(3, 0, 0), shape(9, 1, 1)),
				slide(shape(2, 0, 7), shape(3, 8, 8), shape(4, 2, 2)),
			),
		).toBe(slide(shape(2, 5, 7), shape(3, 8, 8), shape(4, 2, 2), shape(9, 1, 1)));
		expect(mergeXml(was, slide(shape(3, 0, 0)), slide(shape(2, 4, 4), shape(3, 1, 0)))).toBe(
			slide(shape(3, 1, 0)),
		);
	});

	it("moves a slide once when both move it, and not at all when one deletes it", () => {
		const list = (...ids: number[]) =>
			`<p:sldIdLst>${ids.map((id) => `<p:sldId id="${id}"/>`).join("")}</p:sldIdLst>`;
		expect(mergeXml(list(1, 2, 3, 4), list(4, 1, 2, 3), list(1, 4, 2, 3))).toBe(list(4, 1, 2, 3));
		expect(mergeXml(list(1, 2, 3, 4), list(4, 1, 2, 3), list(1, 2, 3))).toBe(list(1, 2, 3));
		expect(mergeXml(list(1, 2, 3), list(1, 2, 3, 9), list(1, 2, 3, 8))).toBe(list(1, 2, 3, 8, 9));
	});

	it("leaves what is not well-formed to the words", () => {
		for (const text of ["<a><b></a></b>", "<a>", "a < b", "</a>", "<a b=c/>"])
			expect(parseXml(text)).toBeUndefined();
		expect(mergeStates("<a one two", "<a ONE two", "<a one TWO")).toBe("<a ONE TWO");
	});
});

describe("states", () => {
	it("merges by key, with what either took out gone", () => {
		const base = { name: "Trip", parts: { a: "x", b: "y" }, at: [1, 1], n: 1 };
		expect(
			mergeStates(
				base,
				{ name: "Trip", parts: { a: "x", b: "z", mine: "m" }, at: [2, 1], n: 1 },
				{ name: "Journey", parts: { a: "x", theirs: "t" }, at: [3, 4], n: 5 },
			),
		).toEqual({ name: "Journey", parts: { a: "x", theirs: "t", mine: "m" }, at: [2, 4], n: 5 });
	});

	it("keeps one side's name, colour or code whole", () => {
		expect(mergeStates("#FF0000", "#FF00AA", "#110000")).toBe("#FF00AA");
	});

	it("undoes one person's step and leaves the other's", () => {
		const before = { pages: ["one", "two"], colour: "red" };
		const step = { pages: ["one", "two", "three"], colour: "blue" };
		const now = { pages: ["ONE", "two", "three"], colour: "blue" };
		expect(mergeStates(step, before, now)).toEqual({ pages: ["ONE", "two"], colour: "red" });
	});

	it("keeps what each adds when both also put things in another order", () => {
		const base = { l: ["a", "b", "c"], o: { a: 1, b: 2 } };
		const mine = { l: ["b", "a", "c", "mine"], o: { b: 2, mine: 3, a: 1 } };
		const theirs = { l: ["b", "theirs", "c", "a"], o: { b: 2, theirs: 4, a: 1 } };
		const merged = mergeStates(base, mine, theirs) as typeof base;
		expect(merged.l.toSorted()).toEqual(["a", "b", "c", "mine", "theirs"]);
		expect(merged.o).toEqual({ a: 1, b: 2, mine: 3, theirs: 4 });
	});

	it("keeps both when each adds something under a new name or in a list", () => {
		expect(mergeStates({}, { a: { x: 1 } }, { a: { y: 2 } })).toEqual({ a: { x: 1, y: 2 } });
		expect(
			mergeStates({ l: [{ id: 1 }] }, { l: [{ id: 1 }, { id: 2 }] }, { l: [{ id: 3 }] }),
		).toEqual({ l: [{ id: 3 }, { id: 2 }] });
	});
});

/** Numbers that look random and are the same in every run. */
function dice(seed: number) {
	let state = seed;
	return (sides: number) => {
		state = (Math.imul(state, 1103515245) + 12345) & 0x7fffffff;
		return (state >> 8) % sides;
	};
}

type Tree = { tag: string; at: string; inside: (Tree | string)[] };

function tree(roll: (sides: number) => number, depth: number): Tree {
	const inside = Array.from({ length: roll(4) }, () =>
		depth === 0 || roll(3) === 0 ? `word${roll(9)} w${roll(9)}` : tree(roll, depth - 1),
	);
	return { tag: "abc"[roll(3)] as string, at: String(roll(5)), inside };
}
const xml = (node: Tree | string): string =>
	typeof node === "string"
		? node
		: `<${node.tag} v="${node.at}">${node.inside.map(xml).join("")}</${node.tag}>`;

function changed(roll: (sides: number) => number, node: Tree): Tree {
	const inside = node.inside.flatMap((child): (Tree | string)[] => {
		const what = roll(10);
		if (what === 0) return [];
		if (what === 1) return [child, tree(roll, 1)];
		if (typeof child === "string") return [what === 2 ? `${child} new${roll(99)}` : child];
		return [what < 6 ? changed(roll, child) : child];
	});
	if (roll(6) === 0) inside.reverse();
	return { ...node, at: roll(6) === 0 ? "9" : node.at, inside };
}

describe("any two changes", () => {
	it("give well-formed XML, whatever they are, and nothing from nowhere", () => {
		for (let seed = 1; seed <= 3000; seed += 1) {
			const roll = dice(seed);
			const was = tree(roll, 3);
			const [base, mine, theirs] = [was, changed(roll, was), changed(roll, was)].map(xml) as [
				string,
				string,
				string,
			];
			const merged = mergeXml(base, mine, theirs) as string;
			expect(parseXml(merged), `seed ${seed}`).toBeDefined();
			expect(mergeXml(base, mine, base)).toBe(mine);
			expect(mergeXml(base, base, theirs)).toBe(theirs);
			expect(mergeXml(base, mine, mine)).toBe(mine);
			const known = `${mine}${theirs}`;
			for (const word of merged.match(/new\d+/g) ?? []) expect(known).toContain(word);
		}
	});

	it("give the same whoever comes first when they are in different places", () => {
		for (let seed = 1; seed <= 500; seed += 1) {
			const roll = dice(seed);
			const base = Array.from({ length: 30 }, (_, index) => ({ id: index, text: `item ${index}` }));
			const edit = (from: number): JsonValue =>
				base.flatMap((item) => {
					if (item.id % 2 !== from) return [item];
					const what = roll(4);
					if (what === 0) return [];
					return [what === 1 ? { ...item, text: `item ${item.id} by ${from}` } : item];
				});
			const [mine, theirs] = [edit(0), edit(1)];
			expect(mergeStates(base, mine, theirs), `seed ${seed}`).toEqual(
				mergeStates(base, theirs, mine),
			);
		}
	});

	it("are merged quickly in a long document", () => {
		const long = Array.from({ length: 20_000 }, (_, index) => p(`Paragraph number ${index}`));
		const mine = long.with(100, p("Mine")).toSpliced(15_000, 1);
		const theirs = long.with(19_000, p("Theirs")).toSpliced(5_000, 0, p("Put in"));
		const start = performance.now();
		const merged = mergeStates(body(...long), body(...mine), body(...theirs)) as string;
		expect(performance.now() - start).toBeLessThan(5_000);
		for (const word of ["Mine", "Theirs", "Put in"]) expect(merged).toContain(word);
		expect(merged).not.toContain("number 15000<");
		expect(merged.match(/<w:p>/g)).toHaveLength(20_000);
	});
});
