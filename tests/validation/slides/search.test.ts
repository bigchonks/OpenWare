import { expect, test } from "vitest";
import type { SlidesCommandResults } from "../../../packages/tool-sdk/src/headless/index.ts";
import {
	expectFrame,
	makeDeck,
	objectNamed,
	openFile,
	openFixture,
	random,
	type Slides,
	selectObjects,
	textOf,
	word,
} from "./support.ts";
import { addedNames, boxAndCircle, STEP } from "./support-review.ts";

async function search(tool: Slides, text: string) {
	await tool.run("help.search");
	const { results } = (await tool.run("help.search-commands", { text })) as SlidesCommandResults;
	return results.map(({ name, menu, shortcut, enabled }) => ({ name, menu, shortcut, enabled }));
}

test("slides.search.run", async () => {
	const values = random("slides.search.run");
	const deck = makeDeck(values);
	const [box] = boxAndCircle(deck);
	const original = ["Title 1", ...deck.shapes.map((shape) => shape.name)];
	const start = values.int(0, 4);
	const typed = "duplicate".slice(start, start + values.int(4, 9 - start));
	const tool = await openFile(deck.file);
	await selectObjects(tool, 3, box.name);
	expect(await search(tool, typed)).toContainEqual({
		name: "Duplicate",
		menu: "Edit",
		shortcut: "Ctrl+D",
		enabled: true,
	});
	await tool.run("help.search-run", { name: "Duplicate" });
	const copies = addedNames(tool, 3, original);
	expect(copies).toHaveLength(1);
	const copy = objectNamed(tool, copies[0] ?? "", 3);
	expectFrame(copy, { ...box, left: box.left + STEP, top: box.top + STEP });
	expect(textOf(copy)).toBe(box.text);
	expect(tool.state().selection.objects).toEqual([copy.name]);
});

test("slides.search.comments", async () => {
	const tool = await openFixture("deck.pptx");
	const results = await search(tool, "comment");
	expect(results).toEqual(
		expect.arrayContaining([
			{ name: "New Comment", menu: "Review", shortcut: "Ctrl+Alt+M", enabled: true },
			{ name: "Comment", menu: "Insert", shortcut: "Ctrl+Alt+M", enabled: true },
		]),
	);
	for (const name of ["Previous Comment", "Next Comment"]) {
		expect(results.find((result) => result.name === name)?.enabled, name).toBe(false);
	}
});

test("slides.search.disabled", async () => {
	const deck = makeDeck(random("slides.search.disabled"));
	const tool = await openFile(deck.file);
	expect(await search(tool, "undo")).toContainEqual(
		expect.objectContaining({ name: "Undo", menu: "Edit", enabled: false }),
	);
	const before = tool.state().slides;
	await tool.run("help.search-run", { name: "Undo" }).catch(() => undefined);
	expect(tool.state().slides).toEqual(before);
});

test("slides.search.none", async () => {
	const values = random("slides.search.none");
	const tool = await openFixture("deck.pptx");
	expect(await search(tool, `zzz${word(values).toLowerCase()}`)).toEqual([]);
});
