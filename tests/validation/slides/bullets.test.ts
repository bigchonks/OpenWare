import { expect, test } from "vitest";
import {
	newPresentation,
	numberAt,
	objectNamed,
	paragraphsOf,
	problemAfter,
	random,
	savePptx,
	selectObjects,
	word,
} from "./support.ts";
import {
	bulletOf,
	CONTENT,
	colourIn,
	editAt,
	FONTS,
	inParagraph,
	labelsOf,
	levelsOf,
	openMade,
	paragraphsIn,
	savedShape,
	shapeIn,
} from "./support-text.ts";

test("slides.bullets.round", async () => {
	const values = random("slides.bullets.round");
	const one = word(values);
	const two = word(values, [one]);
	const tool = await newPresentation();
	await tool.run("text.edit", { object: "Subtitle 2" });
	await tool.run("text.type", { text: `${one}\n${two}` });
	await tool.run("text.select", {
		object: "Subtitle 2",
		start: 0,
		end: one.length + 1 + two.length,
	});
	await tool.run("paragraph.bullets");
	const bulleted = paragraphsIn(shapeIn(await savePptx(tool, { format: "pptx" }), 1, "Subtitle 2"));
	expect(bulleted.map((paragraph) => paragraph.text)).toEqual([one, two]);
	expect(bulleted.map((paragraph) => inParagraph(paragraph, "a:buChar")?.attributes.char)).toEqual([
		"•",
		"•",
	]);
	expect(tool.state().pressed).toContain("Bullets");
	await tool.run("paragraph.bullets");
	const plain = paragraphsIn(shapeIn(await savePptx(tool, { format: "pptx" }), 1, "Subtitle 2"));
	expect(plain.map((paragraph) => paragraph.text)).toEqual([one, two]);
	for (const paragraph of plain) expect(["a:buNone", undefined]).toContain(bulletOf(paragraph));
	expect(labelsOf(objectNamed(tool, "Subtitle 2", 1))).toEqual(["", ""]);
});

test("slides.bullets.numbering", async () => {
	const { tool } = await openMade("slides.bullets.numbering");
	await selectObjects(tool, 2, CONTENT);
	await tool.run("paragraph.numbering", { style: "1) 2) 3)" });
	const paragraphs = paragraphsIn(await savedShape(tool, 2, CONTENT));
	expect(paragraphs).toHaveLength(3);
	for (const paragraph of paragraphs) {
		expect(bulletOf(paragraph), paragraph.text).toBe("a:buAutoNum");
		expect(inParagraph(paragraph, "a:buAutoNum")?.attributes.type, paragraph.text).toBe(
			"arabicParenR",
		);
	}
	expect(labelsOf(objectNamed(tool, CONTENT, 2))).toEqual(["1)", "2)", "3)"]);
	expect(tool.state().pressed).toContain("Numbering");
});

test("slides.bullets.levels", async () => {
	const { values, deck, tool } = await openMade("slides.bullets.levels");
	const [results = "", plans = ""] = deck.points;
	const levels = () => levelsOf(objectNamed(tool, CONTENT, 2));
	await editAt(tool, 2, CONTENT, results.length + 1 + values.int(0, plans.length));
	await tool.run("paragraph.increase-level");
	await tool.run("paragraph.increase-level");
	expect(levels()).toEqual([1, 3, 1]);
	const saved = paragraphsIn(await savedShape(tool, 2, CONTENT));
	expect(saved.map((paragraph) => inParagraph(paragraph)?.attributes.lvl ?? "0")).toEqual([
		"0",
		"2",
		"0",
	]);
	await tool.run("paragraph.decrease-level");
	await tool.run("paragraph.decrease-level");
	expect(levels()).toEqual([1, 1, 1]);
	await tool.run("paragraph.decrease-level");
	expect(levels()).toEqual([1, 1, 1]);
	expect(paragraphsOf(objectNamed(tool, CONTENT, 2))).toEqual(deck.points);
});

test("slides.bullets.tab", async () => {
	const { values, deck, tool } = await openMade("slides.bullets.tab");
	const [results = "", plans = "", questions = ""] = deck.points;
	const start = results.length + 1;
	const levels = () => levelsOf(objectNamed(tool, CONTENT, 2));
	await editAt(tool, 2, CONTENT, start);
	await tool.run("text.type", { text: "\t" });
	expect(levels()).toEqual([1, 2, 1]);
	expect(paragraphsOf(objectNamed(tool, CONTENT, 2))).toEqual(deck.points);
	await tool.run("paragraph.decrease-level");
	expect(levels()).toEqual([1, 1, 1]);
	const split = values.int(1, plans.length - 1);
	await tool.run("text.edit", { object: CONTENT, at: start + split });
	await tool.run("text.type", { text: "\t" });
	expect(paragraphsOf(objectNamed(tool, CONTENT, 2))).toEqual([
		results,
		`${plans.slice(0, split)}\t${plans.slice(split)}`,
		questions,
	]);
	expect(levels()).toEqual([1, 1, 1]);
});

test("slides.bullets.dialog", async () => {
	const { values, tool } = await openMade("slides.bullets.dialog");
	const size = values.int(30, 200);
	const accent = values.int(1, 6);
	const startAt = values.int(2, 20);
	await selectObjects(tool, 2, CONTENT);
	await tool.run("format.bullets-numbering", {
		style: "A. B. C.",
		size,
		colour: `Accent ${accent}`,
		startAt,
	});
	const paragraphs = paragraphsIn(await savedShape(tool, 2, CONTENT));
	expect(paragraphs).toHaveLength(3);
	for (const paragraph of paragraphs) {
		const number = inParagraph(paragraph, "a:buAutoNum");
		expect([number?.attributes.type, numberAt(number, "startAt")], paragraph.text).toEqual([
			"alphaUcPeriod",
			startAt,
		]);
		expect(numberAt(inParagraph(paragraph, "a:buSzPct"), "val"), paragraph.text).toBe(size * 1000);
		expect(colourIn(inParagraph(paragraph, "a:buClr")), paragraph.text).toBe(`accent${accent}`);
	}
	const letters = [0, 1, 2].map((index) => `${String.fromCharCode(64 + startAt + index)}.`);
	expect(labelsOf(objectNamed(tool, CONTENT, 2))).toEqual(letters);
	const font = values.pick(FONTS);
	await tool.run("format.bullets-numbering", { character: "2756", font });
	for (const paragraph of paragraphsIn(await savedShape(tool, 2, CONTENT))) {
		expect(inParagraph(paragraph, "a:buChar")?.attributes.char, paragraph.text).toBe("\u2756");
		expect(inParagraph(paragraph, "a:buFont")?.attributes.typeface, paragraph.text).toBe(font);
	}
});

test("slides.bullets.limits", async () => {
	const { values, tool } = await openMade("slides.bullets.limits");
	await selectObjects(tool, 2, CONTENT);
	const labels = labelsOf(objectNamed(tool, CONTENT, 2));
	expect(labels.filter((label) => label === "")).toEqual([]);
	const size = values.int(401, 999);
	const large = await problemAfter(tool, () => tool.run("format.bullets-numbering", { size }));
	expect(large).toContain("Size");
	expect(large).toContain("25");
	expect(large).toContain("400");
	const small = await problemAfter(tool, () =>
		tool.run("format.bullets-numbering", { style: "1. 2. 3.", startAt: 0 }),
	);
	expect(small).toContain("Start at");
	expect(small).toContain("1");
	expect(small).toContain("9999");
	expect(labelsOf(objectNamed(tool, CONTENT, 2))).toEqual(labels);
	const paragraphs = paragraphsIn(await savedShape(tool, 2, CONTENT));
	for (const paragraph of paragraphs)
		expect(["a:buChar", undefined]).toContain(bulletOf(paragraph));
});
