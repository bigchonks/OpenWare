import { expect, test } from "vitest";
import {
	expectFrame,
	numberAt,
	objectNamed,
	openFixture,
	paragraphsOf,
	random,
	type Slides,
	savePptx,
	selectObjects,
	textOf,
	word,
} from "./support.ts";
import {
	boxOf,
	CONTENT,
	capitalised,
	editAt,
	expectSettings,
	inBody,
	inParagraph,
	labelsOf,
	openMade,
	paragraphsIn,
	shapeIn,
	stateRuns,
} from "./support-text.ts";

/** Types each piece in turn, as the keys are pressed one after the other. */
async function typeEach(tool: Slides, pieces: readonly string[]): Promise<void> {
	for (const text of pieces) await tool.run("text.type", { text });
}

/** The AutoCorrect dialog's 16 options, each on by default. */
const OPTIONS = [
	"showButtons",
	"twoInitialCapitals",
	"capitaliseSentences",
	"capitaliseTableCells",
	"capitaliseDays",
	"capsLock",
	"replaceText",
	"smartQuotes",
	"fractions",
	"ordinals",
	"hyphens",
	"smileys",
	"internetPaths",
	"automaticLists",
	"autofitTitle",
	"autofitBody",
];

test("slides.autocorrect.typing", async () => {
	const { values, deck, tool } = await openMade("slides.autocorrect.typing");
	const quoted = word(values, deck.titles);
	await editAt(tool, 1, "Title 1");
	await typeEach(tool, [" ", '"', quoted, '"', " ", "(c)", " "]);
	expect(textOf(objectNamed(tool, "Title 1", 1))).toBe(`${deck.titles[0]} “${quoted}” © `);
});

test("slides.autocorrect.capitalise-undo", async () => {
	const { values, deck, tool } = await openMade("slides.autocorrect.capitalise-undo");
	const typed = word(values, deck.points).toLowerCase();
	await editAt(tool, 2, CONTENT);
	await typeEach(tool, ["\n", typed, " "]);
	expect(paragraphsOf(objectNamed(tool, CONTENT, 2))).toEqual([
		...deck.points,
		`${capitalised(typed)} `,
	]);
	await tool.run("edit.undo");
	expect(paragraphsOf(objectNamed(tool, CONTENT, 2))).toEqual([...deck.points, `${typed} `]);
});

test("slides.autocorrect.lists", async () => {
	const values = random("slides.autocorrect.lists");
	const item = word(values);
	const tool = await openFixture("blank.pptx");
	await tool.run("shape.choose", { shape: "Text Box" });
	await tool.run("shape.draw", { x: values.int(60, 600), y: values.int(60, 400) });
	await tool.run("text.edit");
	const name = tool.state().selection.editing ?? "";
	await typeEach(tool, ["*", " ", item]);
	const box = objectNamed(tool, name, 1);
	expect(paragraphsOf(box)).toEqual([item]);
	expect(labelsOf(box)).toEqual(["•"]);
	const saved = paragraphsIn(shapeIn(await savePptx(tool), 1, name));
	expect(saved.map((paragraph) => paragraph.text)).toEqual([item]);
	expect(saved.map((paragraph) => inParagraph(paragraph, "a:buChar")?.attributes.char)).toEqual([
		"•",
	]);
});

test("slides.autocorrect.off", async () => {
	const { values, deck, tool } = await openMade("slides.autocorrect.off");
	const quoted = word(values, deck.titles);
	await tool.run("review.autocorrect-options", { replaceText: false, smartQuotes: false });
	await editAt(tool, 1, "Title 1");
	await typeEach(tool, [" ", '"', quoted, '"', " ", "(c)"]);
	expect(textOf(objectNamed(tool, "Title 1", 1))).toBe(`${deck.titles[0]} "${quoted}" (c)`);
});

test("slides.autocorrect.autofit", async () => {
	const { values, deck, tool } = await openMade("slides.autocorrect.autofit");
	const line = word(values, deck.points);
	await editAt(tool, 2, CONTENT);
	const before = objectNamed(tool, CONTENT, 2);
	const sizes = stateRuns(before).map((run) => run.size);
	for (let typed = 0; typed < 20; typed++) await tool.run("text.type", { text: `\n${line}` });
	expect(paragraphsOf(objectNamed(tool, CONTENT, 2))).toHaveLength(23);
	const fitted = shapeIn(await savePptx(tool), 2, CONTENT);
	expect(fitted.text?.autofit).toBe("normal");
	expect(numberAt(inBody(fitted, "a:normAutofit"), "fontScale") ?? 100_000).toBeLessThan(100_000);
	expectFrame(objectNamed(tool, CONTENT, 2), before);
	await tool.run("text.autofit-option", { option: "stop" });
	const stopped = shapeIn(await savePptx(tool), 2, CONTENT);
	expect(numberAt(inBody(stopped, "a:normAutofit"), "fontScale") ?? 100_000).toBe(100_000);
	const full = stateRuns(objectNamed(tool, CONTENT, 2)).map((run) => run.size);
	expect(full).toEqual(full.map(() => sizes[0]));
});

test("slides.autocorrect.settings", async () => {
	const { deck, tool } = await openMade("slides.autocorrect.settings");
	await selectObjects(tool, 3, boxOf(deck).name);
	await expectSettings(
		tool,
		"review.autocorrect-options",
		Object.fromEntries(OPTIONS.map((option) => [option, true])),
		Object.fromEntries(OPTIONS.map((option) => [option, false])),
	);
});
