import { expect, test } from "vitest";
import {
	expectCursor,
	expectSelected,
	makeChapters,
	makeLine,
	openFile,
	place,
	placeAtEnd,
	problemAfter,
	random,
	rangeAt,
	word,
} from "./support.ts";
import { formatted, openLine, openReport, variant } from "./support-text.ts";

test("press.go-to.page", async () => {
	const values = random("press.go-to.page");
	const book = makeChapters(values, values.int(5, 7));
	const page = values.int(2, book.count - 1);
	const tool = await openFile(book.file);
	await place(tool, 1);
	const visits: [number | string, number][] = [
		[page, page],
		["+1", page + 1],
		["-2", page - 1],
		[99, book.count],
	];
	for (const [value, expected] of visits) {
		await tool.run("edit.go-to", { what: "Page", value });
		expectCursor(tool, 4 * expected - 3, 0);
		expect(tool.state().selection.page).toBe(expected);
	}
});

test("press.go-to.items", async () => {
	const { tool } = await openReport("press.go-to.items");
	await place(tool, 1);
	await tool.run("edit.go-to", { what: "Heading", value: 3 });
	expectCursor(tool, 6, 0);
	await tool.run("edit.go-to", { what: "Line", value: 3 });
	expectCursor(tool, 3, 0);
	await tool.run("edit.go-to", { what: "Table", value: 1 });
	expectCursor(tool, 1, 0, { table: 1, row: 1, column: 1 });
});

test("press.go-to.names", async () => {
	const values = random("press.go-to.names");
	const line = makeLine(values);
	const [marked, commented] = [line.word(1, values.int(1, 3)), line.word(1, values.int(4, 7))];
	const [bookmark, author] = [word(values), word(values)];
	const missing = word(values, [bookmark]);
	const text = formatted(
		line.paragraph(1).text,
		{ on: marked, as: { bookmark } },
		{ on: commented, as: { comment: 1 } },
	);
	const comments = [{ author, text: word(values) }];
	const tool = await openFile(variant(line, { 1: { text } }, { comments }));
	await placeAtEnd(tool, 1);
	await tool.run("edit.go-to", { what: "Bookmark", value: bookmark });
	expectSelected(tool, { paragraph: 1, start: marked.start, end: marked.end });
	const problem = await problemAfter(tool, () =>
		tool.run("edit.go-to", { what: "Bookmark", value: missing }),
	);
	expect(problem).toBe(`There is no bookmark named ${missing}.`);
	expectSelected(tool, { paragraph: 1, start: marked.start, end: marked.end });
	await tool.run("edit.go-to", { what: "Comment", value: author });
	expectCursor(tool, 1, commented.start);
});

test("press.go-to.none", async () => {
	const { values, line, tool } = await openLine("press.go-to.none");
	const { start } = line.word(1, values.int(2, 6));
	await place(tool, 1, start);
	const table = () => tool.run("edit.go-to", { what: "Table", value: 1 });
	expect(await problemAfter(tool, table)).toBe("The document has no table.");
	expectCursor(tool, 1, start);
	const footnote = () => tool.run("edit.go-to", { what: "Footnote" });
	expect(await problemAfter(tool, footnote)).toBe("The document has no footnote.");
	expectCursor(tool, 1, start);
});

test("press.go-to.browse", async () => {
	const values = random("press.go-to.browse");
	const book = makeChapters(values, values.int(4, 6));
	const tool = await openFile(book.file);
	await place(tool, 1);
	await tool.run("edit.browse-next");
	expect(tool.state().selection.page).toBe(2);
	await tool.run("edit.go-to", { what: "Heading", value: 1 });
	await tool.run("edit.browse-next");
	expectCursor(tool, 2, 0);
	await tool.run("edit.find", { findWhat: book.shared });
	expectSelected(tool, rangeAt(tool, 3, book.shared));
	await tool.run("edit.browse-next");
	expectSelected(tool, rangeAt(tool, 7, book.shared));
});
