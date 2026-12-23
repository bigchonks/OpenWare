import { expect, test } from "vitest";
import {
	newPresentation,
	objectNamed,
	paragraphsOf,
	random,
	savePptx,
	textOf,
	word,
} from "./support.ts";
import {
	CONTENT,
	distinct,
	editAt,
	inParagraph,
	labelsOf,
	levelsOf,
	nth,
	openMade,
	paragraphsIn,
	runsOf,
	shapeIn,
	stateRuns,
	wordsOf,
} from "./support-text.ts";

test("slides.text.placeholder", async () => {
	const typed = word(random("slides.text.placeholder"));
	const tool = await newPresentation();
	await tool.run("text.edit", { object: "Title 1" });
	await tool.run("text.type", { text: typed });
	const title = objectNamed(tool, "Title 1", 1);
	expect(textOf(title)).toBe(typed);
	expect(distinct(stateRuns(title).map((run) => run.size))).toEqual([60]);
	expect(title.prompt).toBeNull();
	expect(textOf(objectNamed(tool, "Subtitle 2", 1))).toBe("");
	const saved = runsOf(shapeIn(await savePptx(tool, { format: "pptx" }), 1, "Title 1"));
	expect(saved.map((run) => run.text).join("")).toBe(typed);
	expect(saved.map((run) => run.properties.sz)).toEqual(saved.map(() => undefined));
});

test("slides.text.paragraphs", async () => {
	const { values, deck, tool } = await openMade("slides.text.paragraphs");
	const next = word(values, deck.points);
	const steps = word(values, [...deck.points, next]);
	await editAt(tool, 2, CONTENT);
	await tool.run("text.type", { text: "\n" });
	await tool.run("text.type", { text: next });
	await tool.run("text.type", { text: "\v" });
	await tool.run("text.type", { text: steps });
	const content = objectNamed(tool, CONTENT, 2);
	expect(paragraphsOf(content)).toEqual([...deck.points, `${next}\v${steps}`]);
	expect(levelsOf(content)).toEqual([1, 1, 1, 1]);
	const labels = labelsOf(content);
	expect(labels[0]).not.toBe("");
	expect(labels[3]).toBe(labels[0]);
	const saved = paragraphsIn(shapeIn(await savePptx(tool), 2, CONTENT));
	expect(saved.map((paragraph) => paragraph.level)).toEqual([1, 1, 1, 1]);
	const fourth = nth(saved, 3, "saved paragraph");
	expect(fourth.text).toBe(`${next}\v${steps}`);
	expect(fourth.runs.filter((run) => run.kind === "break")).toHaveLength(1);
	expect(inParagraph(fourth, "a:buNone")).toBeUndefined();
});

test("slides.text.move-select", async () => {
	const { values, deck, tool } = await openMade("slides.text.move-select");
	const [first, second] = wordsOf(deck.titles[0]);
	const report = word(values, [first, second]);
	await editAt(tool, 1, "Title 1");
	await tool.run("text.move", { unit: "word", direction: "back" });
	await tool.run("text.move", { unit: "line-end", select: true });
	await tool.run("text.type", { text: report });
	expect(textOf(objectNamed(tool, "Title 1", 1))).toBe(`${first} ${report}`);
});

test("slides.text.delete-word", async () => {
	const { deck, tool } = await openMade("slides.text.delete-word");
	const [first] = wordsOf(deck.titles[0]);
	await editAt(tool, 1, "Title 1");
	await tool.run("text.delete", { direction: "back", unit: "word" });
	expect(textOf(objectNamed(tool, "Title 1", 1))).toBe(`${first} `);
	await tool.run("text.delete", { direction: "back" });
	expect(textOf(objectNamed(tool, "Title 1", 1))).toBe(first);
});

test("slides.text.paragraph-keys", async () => {
	const { values, deck, tool } = await openMade("slides.text.paragraph-keys");
	const [results = "", , questions = ""] = deck.points;
	const goals = word(values, deck.points);
	await editAt(tool, 2, CONTENT, results.length + 1);
	await tool.run("text.move", { unit: "paragraph", direction: "forward", select: true });
	await tool.run("text.type", { text: goals });
	expect(paragraphsOf(objectNamed(tool, CONTENT, 2))).toEqual([results, goals, questions]);
	await tool.run("text.move", { unit: "text", direction: "back" });
	await tool.run("text.delete", { direction: "back" });
	expect(paragraphsOf(objectNamed(tool, CONTENT, 2))).toEqual([results, goals, questions]);
});

test("slides.text.join", async () => {
	const { values, deck, tool } = await openMade("slides.text.join");
	const [results = "", plans = "", questions = ""] = deck.points;
	const done = word(values, deck.points);
	await editAt(tool, 2, CONTENT, results.length + 1);
	await tool.run("text.delete", { direction: "back" });
	expect(paragraphsOf(objectNamed(tool, CONTENT, 2))).toEqual([`${results}${plans}`, questions]);
	await tool.run("select.all");
	await tool.run("text.type", { text: done });
	expect(paragraphsOf(objectNamed(tool, CONTENT, 2))).toEqual([done]);
});
