import { expect, test } from "vitest";
import type { PressState } from "../../../packages/tool-sdk/src/headless/index.ts";
import { PEOPLE, share } from "../../harness/validation.ts";
import {
	makeDocument,
	openFile,
	type Press,
	placeAtEnd,
	png,
	random,
	select,
	selectObjects,
	tableCount,
	word,
} from "./support.ts";
import { typeAtStart } from "./support-files.ts";

// `meet` tells each of the two what the other has selected, as Openware does while both work.

/** The first test starts a process for each of the two. */
const TIME = { timeout: 60_000 };

async function together(id: string) {
	const values = random(id);
	const report = makeDocument(values);
	const texts = report.paragraphs.map(({ text }) => text);
	return { values, texts, ...(await share<PressState>(await openFile(report.file))) };
}

/** What `tool` sees of the other person, of whom there is one. */
function seenBy(tool: Press) {
	const { others } = tool.state();
	expect(others).toHaveLength(1);
	return others[0];
}

const cursorAt = (paragraph: number, offset: number) => ({
	cursor: { paragraph, offset },
	...{ cells: [], objects: [] },
});

test("press.others.cursor", TIME, async () => {
	const { values, texts, one, other, meet } = await together("press.others.cursor");
	expect(one.state().others).toEqual([]);
	const [{ length } = ""] = texts;
	await placeAtEnd(one, 1);
	await meet();
	const { name, colour } = PEOPLE.one;
	expect(seenBy(other)).toMatchObject({ name, colour, ...cursorAt(1, length) });
	await typeAtStart(other, 1, `${word(values)}\n`);
	expect(seenBy(other)).toMatchObject(cursorAt(2, length));
	await meet();
	expect(seenBy(other)).toMatchObject(cursorAt(2, length));
	expect(seenBy(one)).toMatchObject({ name: PEOPLE.other.name, ...cursorAt(2, 0) });
});

test("press.others.text", TIME, async () => {
	const { texts, one, other, meet } = await together("press.others.text");
	const [{ length } = ""] = texts;
	await select(one, { paragraph: 1, start: 0, end: 4 });
	await meet();
	expect(seenBy(other)).toMatchObject({
		ranges: [{ paragraph: 1, start: 0, to: 1, end: 4 }],
		...{ cells: [], objects: [] },
	});
	await placeAtEnd(one, 1);
	await meet();
	expect(seenBy(other)).toMatchObject(cursorAt(1, length));
	for (const { start, end } of seenBy(other)?.ranges ?? []) expect(start).toBe(end);
});

test("press.others.object", TIME, async () => {
	const { one, other, meet } = await together("press.others.object");
	const picture = { name: "photo.png", bytes: png(40, 40, () => "#2563EB") };
	await placeAtEnd(one, 1);
	await one.run("insert.pictures", { files: [picture] });
	const name = one.state().objects.find(({ kind }) => kind === "picture")?.name ?? "";
	await selectObjects(one, name);
	await meet();
	expect(seenBy(other)).toMatchObject({ cursor: null, ranges: [], cells: [], objects: [name] });
	await selectObjects(other, name);
	await other.run("text.delete");
	expect(seenBy(other)?.objects).toEqual([]);
	await meet();
	expect(seenBy(other)?.objects).toEqual([]);
});

test("press.others.cells", TIME, async () => {
	const { texts, one, other, meet } = await together("press.others.cells");
	await placeAtEnd(one, texts.length);
	await one.run("table.insert", { rows: 2, columns: 2 });
	const table = tableCount(one);
	await one.run("table.select", { what: "row", table, row: 2, column: 1 });
	await meet();
	expect(seenBy(other)).toMatchObject({
		cells: [1, 2].map((column) => ({ table, row: 2, column })),
		objects: [],
	});
});
