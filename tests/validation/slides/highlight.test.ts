import { expect, test } from "vitest";
import { find, numberAt, selectObjects } from "./support.ts";
import {
	boxOf,
	colourElement,
	colourIn,
	inRun,
	openMade,
	runsOf,
	runWith,
	savedShape,
	selectText,
	type Values,
	wordsOf,
} from "./support-text.ts";

/** The highlight colours of Format > Text Highlight Colour with their hex values, as text.highlight names them. */
const HIGHLIGHTS = {
	Yellow: "FFFF00",
	"Bright Green": "00FF00",
	Turquoise: "00FFFF",
	Pink: "FF00FF",
	Blue: "0000FF",
	Red: "FF0000",
	"Dark Blue": "000080",
	Teal: "008080",
	Green: "008000",
	Violet: "800080",
	"Dark Red": "800000",
	"Dark Yellow": "808000",
	"Grey -50%": "808080",
	"Grey -25%": "C0C0C0",
	Black: "000000",
} as const;

function highlightFor(values: Values): [string, string] {
	const name = values.pick(Object.keys(HIGHLIGHTS) as (keyof typeof HIGHLIGHTS)[]);
	return [name, HIGHLIGHTS[name]];
}

test("slides.highlight.yellow", async () => {
	const { values, deck, tool } = await openMade("slides.highlight.yellow");
	const [first, second] = wordsOf(deck.titles[0]);
	const [colour, hex] = highlightFor(values);
	await selectText(tool, 1, "Title 1", [first.length + 1, first.length + 1 + second.length]);
	await tool.run("text.highlight", { colour });
	const shape = await savedShape(tool, 1, "Title 1");
	expect(colourIn(inRun(runWith(shape, second), "a:highlight"))).toBe(hex);
	expect(inRun(runWith(shape, `${first} `), "a:highlight")).toBeUndefined();
});

test("slides.highlight.remove", async () => {
	const { deck, tool } = await openMade("slides.highlight.remove");
	const [first, second] = wordsOf(deck.titles[0]);
	await selectText(tool, 1, "Title 1", [first.length + 1, first.length + 1 + second.length]);
	await tool.run("text.highlight", { colour: "Yellow" });
	const given = await savedShape(tool, 1, "Title 1");
	expect(colourIn(inRun(runWith(given, second), "a:highlight"))).toBe("FFFF00");
	await tool.run("text.highlight", { colour: "No Colour" });
	const runs = runsOf(await savedShape(tool, 1, "Title 1"));
	expect(runs.map((run) => run.text).join("")).toBe(`${first} ${second}`);
	for (const run of runs) expect(inRun(run, "a:highlight"), run.text).toBeUndefined();
});

test("slides.highlight.object", async () => {
	const { values, deck, tool } = await openMade("slides.highlight.object");
	const box = boxOf(deck);
	const [colour, hex] = highlightFor(values);
	await selectObjects(tool, 3, box.name);
	await tool.run("text.highlight", { colour });
	const runs = runsOf(await savedShape(tool, 3, box.name));
	expect(runs.map((run) => run.text).join("")).toBe(box.text);
	for (const run of runs) expect(colourIn(inRun(run, "a:highlight")), run.text).toBe(hex);
});

test("slides.highlight.shadow", async () => {
	const { deck, tool } = await openMade("slides.highlight.shadow");
	const box = boxOf(deck);
	await selectObjects(tool, 3, box.name);
	await tool.run("text.shadow");
	const shadowed = runsOf(await savedShape(tool, 3, box.name));
	expect(shadowed.length).toBeGreaterThan(0);
	for (const run of shadowed) {
		const shadow = inRun(run, "a:effectLst/a:outerShdw");
		expect(shadow, `a:outerShdw of ${run.text}`).toBeDefined();
		const place = ["dist", "blurRad", "dir"].map((name) => numberAt(shadow, name));
		expect(place, `dist, blurRad and dir of ${run.text}`).toEqual([38100, 38100, 2700000]);
		expect(["000000", "black"]).toContain(colourIn(shadow));
		const alpha = find(colourElement(shadow), "a:alpha");
		expect(numberAt(alpha, "val"), `alpha of ${run.text}`).toBe(43137);
	}
	expect(tool.state().pressed).toContain("Text Shadow");
	await tool.run("text.shadow");
	const plain = runsOf(await savedShape(tool, 3, box.name));
	for (const run of plain) expect(inRun(run, "a:effectLst/a:outerShdw"), run.text).toBeUndefined();
});
