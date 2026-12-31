import { expect, test } from "vitest";
import type { SlidesState } from "../../../packages/tool-sdk/src/headless/index.ts";
import { PEOPLE, share } from "../../harness/validation.ts";
import { makeDeck, openFile, random, type Slides, selectObjects, word } from "./support.ts";

// `meet` tells each of the two what the other has selected, as Openware does while both work.

/** The first test starts a process for each of the two. */
const TIME = { timeout: 60_000 };

const TITLE = "Title 1";

async function together(id: string) {
	const values = random(id);
	const deck = makeDeck(values);
	const [box] = deck.shapes;
	if (box === undefined) throw new Error("The deck has a shape");
	return { values, deck, box, ...(await share<SlidesState>(await openFile(deck.file))) };
}

/** What `tool` sees of the other person, of whom there is one. */
function seenBy(tool: Slides) {
	const { others } = tool.state();
	expect(others).toHaveLength(1);
	return others[0];
}

const NOTHING = { objects: [], editing: null, text: null };

test("slides.others.selected", TIME, async () => {
	const { box, one, other, meet } = await together("slides.others.selected");
	expect(one.state().others).toEqual([]);
	await other.run("slide.select", { slide: 1 });
	await selectObjects(one, 3, box.name);
	await meet();
	const { name, colour } = PEOPLE.one;
	expect(seenBy(other)).toMatchObject({ name, colour, slide: 3, ...NOTHING, objects: [box.name] });
	expect(seenBy(one)).toMatchObject({ name: PEOPLE.other.name, slide: 1 });
	await one.run("select.none");
	await meet();
	expect(seenBy(other)).toMatchObject({ slide: 3, ...NOTHING });
});

test("slides.others.typing", TIME, async () => {
	const { values, deck, one, other, meet } = await together("slides.others.typing");
	const [, title = ""] = deck.titles;
	const typed = `${word(values, deck.titles)} `;
	await one.run("slide.select", { slide: 2 });
	await one.run("text.edit", { object: TITLE, at: "end" });
	await meet();
	await other.run("slide.select", { slide: 2 });
	await other.run("text.edit", { object: TITLE, at: 0 });
	await other.run("text.type", { text: typed });
	const end = typed.length + title.length;
	const cursor = { slide: 2, objects: [], editing: TITLE, text: { start: end, end } };
	expect(seenBy(other)).toMatchObject(cursor);
	await meet();
	expect(seenBy(other)).toMatchObject(cursor);
	await one.run("text.select", { start: end - 3, end });
	await meet();
	expect(seenBy(other)).toMatchObject({ ...cursor, text: { start: end - 3, end } });
});

test("slides.others.cell", TIME, async () => {
	const { values, deck, one, other, meet } = await together("slides.others.cell");
	const typed = word(values, deck.titles);
	await one.run("slide.select", { slide: 3 });
	await one.run("table.insert", { rows: 2, columns: 3 });
	const { objects } = one.state().slides[2] ?? { objects: [] };
	const name = objects.find(({ kind }) => kind === "table")?.name ?? "";
	await one.run("text.edit", { object: name, cell: [2, 1] });
	await one.run("text.type", { text: typed });
	await meet();
	const { length } = typed;
	expect(seenBy(other)).toMatchObject({
		...{ slide: 3, objects: [], editing: name },
		text: { start: length, end: length },
	});
});

test("slides.others.gone", TIME, async () => {
	const { box, one, other, meet } = await together("slides.others.gone");
	await selectObjects(one, 3, box.name);
	await meet();
	await selectObjects(other, 3, box.name);
	await other.run("edit.delete");
	expect(seenBy(other)).toMatchObject({ slide: 3, ...NOTHING });
	await meet();
	expect(seenBy(other)).toMatchObject({ slide: 3, ...NOTHING });
});
