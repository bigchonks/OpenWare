import { expect, test } from "vitest";
import type { SlidesFoundMatch } from "../../../packages/tool-sdk/src/headless/index.ts";
import {
	objectNamed,
	openFile,
	paragraphsOf,
	problemAfter,
	random,
	type Slides,
	selectObjects,
	slideAt,
	word,
} from "./support.ts";
import {
	allTexts,
	boxOf,
	CONTENT,
	deckFile,
	drawTexts,
	expectSettings,
	freshWord,
	openMade,
} from "./support-text.ts";

const NOT_FOUND = "The search item wasn't found.";

/** Finds `findWhat` as Find Next does and expects the match it selects: its slide, object and offsets. */
async function expectFound(
	tool: Slides,
	args: Readonly<Record<string, unknown>>,
	match: SlidesFoundMatch,
): Promise<void> {
	const found = (await tool.run("edit.find", args)) as SlidesFoundMatch;
	expect(found).toMatchObject(match);
	const { current, selection } = tool.state();
	expect(current).toBe(match.slide);
	expect(selection.editing).toBe(match.object);
	expect(selection.text).toEqual({ start: match.start, end: match.end });
}

test("slides.find.next", async () => {
	const values = random("slides.find.next");
	// A vowel then a consonant, which joins no two words below: each starts with a consonant and ends with a vowel.
	const part = values.pick([..."aeiou"]) + values.pick([..."bdfgklmnprstvz"]);
	const texts = drawTexts(values, [part]);
	const [a, b, c, d] = [0, 1, 2, 3].map(() => freshWord(values, [], [part]));
	const points = [
		`${a}${part}${(b ?? "").toLowerCase()}`,
		texts.points[1] ?? "",
		`${c}${part}${(d ?? "").toLowerCase()}`,
	];
	const tool = await openFile(deckFile(word(values), { ...texts, points }));
	const first = (a ?? "").length;
	const earliest = { slide: 2, object: CONTENT, start: first, end: first + part.length };
	await expectFound(tool, { findWhat: part }, earliest);
	const second = `${points[0]}\n${points[1]}\n`.length + (c ?? "").length;
	await expectFound(
		tool,
		{ findWhat: part },
		{ slide: 2, object: CONTENT, start: second, end: second + part.length },
	);
	// There are only these two, so the search goes on past the last slide to the first of them.
	await expectFound(tool, { findWhat: part }, earliest);
});

test("slides.find.match-case", async () => {
	const values = random("slides.find.match-case");
	const texts = drawTexts(values);
	const name = texts.box.name;
	const tool = await openFile(deckFile(word(values), { ...texts, box: { name, text: name } }));
	const findWhat = name.toLowerCase();
	const problem = await problemAfter(tool, () =>
		tool.run("edit.find", { findWhat, matchCase: true }),
	);
	expect(problem).toBe(NOT_FOUND);
	await expectFound(
		tool,
		{ findWhat, matchCase: false },
		{ slide: 3, object: name, start: 0, end: name.length },
	);
});

test("slides.find.whole-words", async () => {
	const values = random("slides.find.whole-words");
	const part = word(values).slice(0, 4);
	const texts = drawTexts(values, [part]);
	const [results = "", plans = "", questions = ""] = texts.points;
	const longer = `${part}${plans.slice(4).toLowerCase()}`;
	const tool = await openFile(
		deckFile(word(values), { ...texts, points: [results, longer, questions] }),
	);
	const problem = await problemAfter(tool, () =>
		tool.run("edit.find", { findWhat: part, wholeWords: true }),
	);
	expect(problem).toBe(NOT_FOUND);
	const start = results.length + 1;
	await expectFound(
		tool,
		{ findWhat: part, wholeWords: false },
		{ slide: 2, object: CONTENT, start, end: start + part.length },
	);
});

test("slides.find.replace", async () => {
	const { values, deck, tool } = await openMade("slides.find.replace");
	const [results = "", plans = "", questions = ""] = deck.points;
	const goals = word(values, [...deck.points, ...deck.titles]);
	const before = allTexts(tool);
	await tool.run("edit.find", { findWhat: plans });
	await tool.run("edit.replace", { findWhat: plans, replaceWith: goals });
	expect(paragraphsOf(objectNamed(tool, CONTENT, 2))).toEqual([results, goals, questions]);
	const expected = before.map((texts, index) =>
		index === 1 ? { ...texts, [CONTENT]: [results, goals, questions].join("\n") } : texts,
	);
	expect(allTexts(tool)).toEqual(expected);
});

test("slides.find.replace-all", async () => {
	const values = random("slides.find.replace-all");
	const texts = drawTexts(values);
	const [speak = "", slowly = ""] = texts.notes.split(" ");
	const talk = freshWord(values, [speak, slowly]);
	const tool = await openFile(deckFile(word(values), texts));
	const replaced = await tool.run("edit.replace-all", { findWhat: speak, replaceWith: talk });
	expect(replaced).toBe(1);
	expect(slideAt(tool, 2).notes).toBe(`${talk} ${slowly}`);
	await tool.run("edit.undo");
	expect(slideAt(tool, 2).notes).toBe(texts.notes);
});

test("slides.find.settings", async () => {
	const { values, deck, tool } = await openMade("slides.find.settings");
	const findWhat = word(values);
	const replaceWith = word(values, [findWhat]);
	const defaults = { matchCase: false, wholeWords: false };
	const changed = { matchCase: true, wholeWords: true };
	await selectObjects(tool, 3, boxOf(deck).name);
	await expectSettings(tool, "edit.find", defaults, { findWhat, ...changed });
	await expectSettings(tool, "edit.replace", defaults, { findWhat, replaceWith, ...changed });
	await expectSettings(tool, "edit.replace-all", defaults, { findWhat, replaceWith, ...changed });
});
