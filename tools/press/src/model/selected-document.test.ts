import { beforeEach, expect, test } from "vitest";
import { createSession } from "../headless.ts";
import { currentDocument, selection } from "./document.ts";
import { readInline } from "./inline.ts";
import { layOut } from "./layout.ts";
import { selectedDocument } from "./selected-document.ts";
import { NO_MARKS } from "./shown-marks.ts";
import { paragraphsWithin } from "./stories.ts";

let session: Awaited<ReturnType<typeof createSession>>;

beforeEach(async () => {
	session = await createSession();
});

function extract() {
	const document = selectedDocument(currentDocument(), selection());
	if (document === undefined) return undefined;
	const { labelOf } = layOut(document, NO_MARKS);
	return paragraphsWithin(document.body).map((paragraph) => {
		return [labelOf(paragraph), readInline(paragraph.element).text];
	});
}

test("The selected characters are left, the paragraphs in between whole", async () => {
	await session.run("text.type", { text: "One\nTwo\nThree" });
	expect(extract()).toBeUndefined();
	await session.run("text.select", { paragraph: 1, start: 1, to: 3, end: 2 });
	expect(extract()).toEqual([
		[undefined, "ne"],
		[undefined, "Two"],
		[undefined, "Th"],
	]);
	await session.run("text.select", { paragraph: 1, start: 0, to: 2, end: 0 });
	expect(extract()).toEqual([[undefined, "One"]]);
});

test("Selected cells are left in a table of their own", async () => {
	await session.run("table.insert", { columns: 2, rows: 2 });
	for (const [row, column, text] of [
		[1, 1, "a"],
		[1, 2, "b"],
		[2, 1, "c"],
		[2, 2, "d"],
	] as const) {
		await session.run("text.place", { in: { table: 1, row, column }, paragraph: 1 });
		await session.run("text.type", { text });
	}
	await session.run("table.select", { row: 1, column: 2, toRow: 2, toColumn: 2 });
	expect(extract()?.map(([, text]) => text)).toEqual(["b", "d", ""]);
	const table = selectedDocument(currentDocument(), selection())?.body.tables[0];
	expect(table?.rows.map(({ cells }) => cells.length)).toEqual([1, 1]);
});

test("A list goes on with the numbers it has in the document", async () => {
	await session.run("text.type", { text: "One\nTwo\nThree" });
	await session.run("text.select", { paragraph: 1, to: 3 });
	await session.run("paragraph.numbering");
	await session.run("text.select", { paragraph: 2, to: 3 });
	const numbers = extract()?.map(([label]) => label);
	expect(numbers).toEqual(["2.", "3."]);
});
