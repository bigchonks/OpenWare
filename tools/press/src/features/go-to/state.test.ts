import { beforeEach, expect, test } from "vitest";
import { createSession } from "../../headless.ts";

type Session = Awaited<ReturnType<typeof createSession>>;

let session: Session;

beforeEach(async () => {
	session = await createSession();
});

async function type(text: string): Promise<void> {
	await session.run("text.type", { text });
}

async function goTo(what?: string, value?: unknown) {
	return await session.run("edit.go-to", { what, value });
}

function cursor() {
	return session.state().selection.cursor;
}

const inBody = (paragraph: number, offset = 0) => ({ in: null, paragraph, offset });

test("Goes to lines by number, on and back, and stays at the last and the first", async () => {
	await type("one\ntwo\nthree");
	expect(await goTo("Line", 2)).toEqual({ page: 1, paragraph: 2, offset: 0 });
	await goTo(undefined, "-1");
	expect(cursor()).toEqual(inBody(1));
	await goTo();
	expect(cursor()).toEqual(inBody(2));
	await session.run("text.place", { paragraph: 3, offset: 2 });
	await session.run("edit.browse-next");
	expect(cursor()).toEqual(inBody(3, 2));
	await session.run("edit.browse-previous");
	expect(cursor()).toEqual(inBody(2));
	await goTo("Line", 1e15);
	expect(cursor()).toEqual(inBody(3));
	await goTo("Line", "-99");
	expect(cursor()).toEqual(inBody(1));
});

test("Goes from table to table, telling the cell that the cursor is in", async () => {
	await session.run("table.insert", { columns: 2, rows: 1 });
	await session.run("text.move", { to: "document-end" });
	await session.run("table.insert", { columns: 1, rows: 1 });
	await session.run("text.move", { to: "document-start" });
	await session.run("text.place", { in: { table: 1, row: 1, column: 2 } });
	const second = { table: 2, row: 1, column: 1 };
	expect(await goTo("Table")).toEqual({ page: 1, paragraph: 1, offset: 0, in: second });
	await session.run("edit.browse-previous");
	expect(cursor()).toEqual({ in: { ...second, table: 1 }, paragraph: 1, offset: 0 });
});

test("Goes from a footnote's text to the marks beside its own", async () => {
	await type("one two");
	await session.run("text.place", { offset: 3 });
	await session.run("note.insert-footnote");
	await session.run("text.place", { offset: 8 });
	await session.run("note.insert-footnote");
	await session.run("text.place", { in: { footnote: 1 }, paragraph: 1 });
	await goTo("Footnote");
	expect(cursor()).toEqual(inBody(1, 8));
	await goTo("Footnote", 1);
	expect(cursor()).toEqual(inBody(1, 3));
});

test("Goes to a section, whose number the breaks before it give", async () => {
	await type("one");
	await session.run("layout.section-break", { kind: "next-page" });
	await type("two");
	expect(await goTo("Section", 1)).toMatchObject({ page: 1, paragraph: 1 });
	expect(await goTo("Section", "+1")).toMatchObject({ page: 2, offset: 0 });
});

test("Goes round to the first comment of a reviewer who has none further on", async () => {
	await type("one two");
	await session.run("text.select", { start: 0, end: 3 });
	await session.run("comment.new");
	await session.run("comment.post", { text: "Why?", author: "Ana" });
	await session.run("text.place", { offset: 7 });
	await goTo("Comment", "ana");
	expect(cursor()).toEqual(inBody(1));
	await expect(goTo("Comment", "Sam")).rejects.toThrow("There are no comments by Sam.");
});

test("Browses matches after a search without going round, and items after Go To", async () => {
	await type("cat\ndog\ncat");
	await session.run("text.place", {});
	await session.run("edit.browse-next");
	expect(cursor()).toEqual(inBody(1));
	await session.run("edit.find", { findWhat: "cat" });
	const places = [];
	for (const step of ["next", "next", "previous", "previous"]) {
		await session.run(`edit.browse-${step}`);
		places.push(session.state().selection.ranges[0]?.paragraph);
	}
	expect(places).toEqual([3, 3, 1, 1]);
	await goTo("Line", 1);
	await session.run("edit.browse-next");
	expect(cursor()).toEqual(inBody(2));
});

test("Answers what it cannot go to with a problem and stays", async () => {
	await type("one");
	await expect(goTo("Table")).rejects.toThrow("The document has no table.");
	await expect(goTo("Equation", 1)).rejects.toThrow("The document has no equation.");
	await expect(goTo("Bookmark", "Here")).rejects.toThrow("There is no bookmark named Here.");
	await expect(goTo("Line", "Here")).rejects.toThrow("Enter a number");
	await expect(goTo("Line", 0)).rejects.toThrow("Enter a number");
	await expect(goTo("Chapter")).rejects.toThrow("Page, Section");
	expect(cursor()).toEqual(inBody(1, 3));
});
