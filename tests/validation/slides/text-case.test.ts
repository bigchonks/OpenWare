import { expect, test } from "vitest";
import { objectNamed, selectObjects, textOf, themeOf, word } from "./support.ts";
import {
	boxOf,
	capitalised,
	inRun,
	nth,
	openMade,
	paragraphsIn,
	runsOf,
	savedShape,
	selectText,
	stateRuns,
	wordsOf,
} from "./support-text.ts";

/** Each letter's case swapped, as tOGGLE cASE does. */
function toggled(text: string): string {
	return [...text]
		.map((letter) =>
			letter === letter.toUpperCase() ? letter.toLowerCase() : letter.toUpperCase(),
		)
		.join("");
}

test("slides.text-case.upper", async () => {
	const { deck, tool } = await openMade("slides.text-case.upper");
	const title = deck.titles[0] ?? "";
	await selectObjects(tool, 1, "Title 1");
	await tool.run("text.change-case", { case: "upper" });
	const runs = runsOf(await savedShape(tool, 1, "Title 1"));
	expect(runs.map((run) => run.text).join("")).toBe(title.toUpperCase());
	for (const run of runs)
		expect([undefined, "none"], `cap of ${run.text}`).toContain(run.properties.cap);
});

test("slides.text-case.words", async () => {
	const { deck, tool } = await openMade("slides.text-case.words");
	const [first, second] = wordsOf(deck.titles[0]);
	const everyWord = `${capitalised(first)} ${capitalised(second)}`;
	await selectObjects(tool, 1, "Title 1");
	await tool.run("text.change-case", { case: "capitalise" });
	expect(textOf(objectNamed(tool, "Title 1", 1))).toBe(everyWord);
	await tool.run("text.change-case", { case: "toggle" });
	expect(textOf(objectNamed(tool, "Title 1", 1))).toBe(toggled(everyWord));
});

test("slides.text-case.sentence", async () => {
	const { values, deck, tool } = await openMade("slides.text-case.sentence");
	const taken = [...deck.titles.flatMap((title) => wordsOf(title))];
	const [a, b, c, d] = [0, 1, 2, 3].map(() => {
		const made = word(values, taken);
		taken.push(made);
		return made;
	});
	const shouted = `${a} ${b}. ${c} ${d}`.toUpperCase();
	await selectText(tool, 2, "Title 1", [0, (deck.titles[1] ?? "").length]);
	await tool.run("text.type", { text: shouted });
	expect(textOf(objectNamed(tool, "Title 1", 2))).toBe(shouted);
	await tool.run("text.select", { object: "Title 1", start: 0, end: shouted.length });
	await tool.run("text.change-case", { case: "sentence" });
	expect(textOf(objectNamed(tool, "Title 1", 2))).toBe(
		`${capitalised(a ?? "")} ${(b ?? "").toLowerCase()}. ${capitalised(c ?? "")} ${(d ?? "").toLowerCase()}`,
	);
});

test("slides.text-case.selection", async () => {
	const { deck, tool } = await openMade("slides.text-case.selection");
	const [first, second] = wordsOf(deck.titles[0]);
	await selectText(tool, 1, "Title 1", [first.length + 1, first.length + 1 + second.length]);
	await tool.run("text.change-case", { case: "upper" });
	expect(textOf(objectNamed(tool, "Title 1", 1))).toBe(`${first} ${second.toUpperCase()}`);
});

test("slides.text-case.cycle", async () => {
	const { deck, tool } = await openMade("slides.text-case.cycle");
	const title = deck.titles[0] ?? "";
	await selectObjects(tool, 1, "Title 1");
	await tool.run("text.cycle-case");
	expect(textOf(objectNamed(tool, "Title 1", 1))).toBe(title.toLowerCase());
	await tool.run("text.cycle-case");
	expect(textOf(objectNamed(tool, "Title 1", 1))).toBe(title.toUpperCase());
	await tool.run("text.cycle-case");
	expect(textOf(objectNamed(tool, "Title 1", 1))).toBe(title);
});

test("slides.text-case.clear", async () => {
	const { deck, tool } = await openMade("slides.text-case.clear");
	const box = boxOf(deck);
	await selectObjects(tool, 3, box.name);
	await tool.run("text.bold", { on: true });
	await tool.run("text.font-size", { size: 32 });
	await tool.run("text.font-colour", { colour: "Accent 2" });
	await tool.run("paragraph.align-right");
	const accent2 = themeOf(tool, 3).colours.accent2;
	for (const run of stateRuns(objectNamed(tool, box.name, 3))) {
		expect([run.bold, run.size, run.colour.hex], `${run.text} as given`).toEqual([
			true,
			32,
			accent2,
		]);
	}
	await tool.run("text.clear-formatting");
	const shape = await savedShape(tool, 3, box.name);
	const runs = runsOf(shape);
	expect(runs.map((run) => run.text).join("")).toBe(box.text);
	for (const run of runs) {
		expect(run.properties.b, `b of ${run.text}`).toBeUndefined();
		expect(run.properties.sz, `sz of ${run.text}`).toBeUndefined();
		expect(inRun(run, "a:solidFill"), `a:solidFill of ${run.text}`).toBeUndefined();
	}
	expect(nth(paragraphsIn(shape), 0, "paragraph").align).toBe("r");
});
