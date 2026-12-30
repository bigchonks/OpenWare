import { strFromU8, unzipSync } from "fflate";
import { beforeEach, describe, expect, test } from "vitest";
import { createSession } from "../../headless.ts";

let session: Awaited<ReturnType<typeof createSession>>;
/** An empty document, as another file to paste into. */
let empty: Uint8Array;

const run = (command: string, args = {}) => session.run(command, args);
const type = (text: string) => run("text.type", { text });
const place = (paragraph: number, offset = 0) => run("text.place", { paragraph, offset });
const select = (paragraph: number, start: number, end: number, to = paragraph) =>
	run("text.select", { paragraph, start, to, end });
const openOther = () => session.open([{ name: "other.docx", bytes: empty }]);
const blocks = () => session.state().body;

/** The text of each paragraph of the body, and "[table]" for a table. */
const texts = () =>
	blocks().map((block) =>
		block.kind === "paragraph" ? block.runs.map(({ text }) => text).join("") : "[table]",
	);

/** The text of each cell of a table, row by row. */
function cells(at: number): string[][] {
	const table = blocks()[at];
	if (table?.kind !== "table") return [];
	return table.rows.map((row) =>
		row.cells.map(({ blocks: inside }) =>
			inside
				.map((block) =>
					block.kind === "paragraph" ? block.runs.map(({ text }) => text).join("") : "[table]",
				)
				.join("/"),
		),
	);
}

const labels = () =>
	blocks().map((block) => (block.kind === "paragraph" ? (block.list?.label ?? null) : null));
const cursor = () => {
	const { cursor: at } = session.state().selection;
	return at && [at.paragraph, at.offset];
};
const objects = () => session.state().objects.map(({ name }) => name);

async function savedFiles(): Promise<Record<string, Uint8Array>> {
	return unzipSync((await session.save()).bytes);
}

async function savedPart(path: string): Promise<string> {
	const part = (await savedFiles())[path];
	return part === undefined ? "" : strFromU8(part);
}

/** The head of a PNG picture and its end: all that Press reads of one. */
function png(width: number, height: number) {
	const bytes = new Uint8Array(45);
	bytes.set([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
	bytes.set([0, 0, 0, 13, 0x49, 0x48, 0x44, 0x52], 8);
	const view = new DataView(bytes.buffer);
	view.setUint32(16, width);
	view.setUint32(20, height);
	bytes.set([0x49, 0x45, 0x4e, 0x44], 37);
	return { name: "photo.png", bytes };
}

/** Puts a table of two columns at the cursor, its cells reading a1, b1, a2 and so on. */
async function insertTable(rows: number): Promise<void> {
	await run("table.insert", { columns: 2, rows });
	for (let row = 1; row <= rows; row += 1) {
		for (const [at, name] of ["a", "b"].entries()) {
			await run("text.place", { in: { table: 1, row, column: at + 1 }, paragraph: 1, offset: 0 });
			await type(`${name}${row}`);
		}
	}
}

beforeEach(async () => {
	session = await createSession();
	empty = (await session.save()).bytes;
});

describe("text", () => {
	test("keeps its formatting, and each step has its own name in the Undo list", async () => {
		await type("The quick brown fox");
		await select(1, 4, 9);
		await run("text.bold");
		await run("edit.cut");
		await place(1, 9);
		await run("edit.paste");
		expect(texts()).toEqual(["The brown quick fox"]);
		const [line] = blocks();
		const bold = line?.kind === "paragraph" ? line.runs.filter((each) => each.bold) : [];
		expect(bold.map(({ text }) => text)).toEqual(["quick"]);
		expect(session.state().undo.slice(0, 2)).toEqual(["Paste", "Cut"]);
		await run("edit.undo");
		await run("edit.undo");
		expect(texts()).toEqual(["The quick brown fox"]);
	});

	test("Cut takes the space before a sign", async () => {
		await type("Hello there, you (and me)");
		await select(1, 6, 11);
		await run("edit.cut");
		await select(1, 16, 18);
		await run("edit.cut");
		expect(texts()).toEqual(["Hello, you (and)"]);
	});

	test("pastes over what is selected, and again with Repeat", async () => {
		await type("one two three");
		await select(1, 0, 3);
		await run("edit.copy");
		await select(1, 8, 13);
		await run("edit.paste");
		expect(texts()).toEqual(["one two one"]);
		expect(cursor()).toEqual([1, 11]);
		await run("edit.repeat");
		expect(texts()).toEqual(["one two one one"]);
	});

	test("parts a paragraph for whole paragraphs and goes on after them", async () => {
		await type("Head\nBody\nabcd");
		await place(1);
		await run("style.apply", { style: "Heading 1" });
		await select(1, 0, 4, 2);
		await run("edit.copy");
		await place(3, 2);
		await run("edit.paste");
		expect(texts()).toEqual(["Head", "Body", "ab Head", "Body cd"]);
		expect(cursor()).toEqual([4, 4]);
		await select(1, 0, 0, 2);
		await run("edit.copy");
		await place(4, 0);
		await run("edit.paste");
		expect(texts()).toEqual(["Head", "Body", "ab Head", "Head", "Body cd"]);
		expect(session.state().body[3]).toMatchObject({ style: "Heading 1" });
	});

	test("of another app is a paragraph for each line, in the formatting at the cursor", async () => {
		await type("ab");
		await place(1, 1);
		await run("edit.paste", { text: "one\r\ntwo" });
		expect(texts()).toEqual(["aone", "twob"]);
		await run("edit.paste", { html: "<style>p{}</style><p>x &amp; <b>y</b></p><p>z</p>" });
		expect(texts()).toEqual(["aone", "twox & y", "zb"]);
	});

	test("goes into a comment without its formatting", async () => {
		await type("One\nTwo");
		await select(1, 0, 3, 2);
		await run("edit.copy");
		await run("comment.new");
		await run("comment.post", { text: "So" });
		await run("text.place", { in: { comment: 1 }, paragraph: 1, offset: 2 });
		await run("edit.paste");
		expect(session.state().comments[0]?.text).toBe("SoOne\nTwo");
	});

	test("goes into a header that the file has none of yet", async () => {
		await type("Name of it");
		await select(1, 0, 4);
		await run("edit.copy");
		const header = { header: "primary", section: 1 };
		await run("text.place", { in: header, paragraph: 1, offset: 0 });
		await run("edit.paste");
		const part = Object.keys(await savedFiles()).find((path) => /^word\/header\d+/.test(path));
		expect(await savedPart(part ?? "")).toContain("Name");
	});
});

describe("into another document", () => {
	test("brings styles, lists and links that it lacks", async () => {
		await type("One\nTwo\nsee this");
		await select(1, 0, 3, 2);
		await run("style.list-bullet");
		await select(3, 4, 8);
		await run("insert.link", { address: "https://example.com/a" });
		await place(3);
		await run("style.apply", { style: "Quote" });
		await run("select.all");
		await run("edit.copy");
		await openOther();
		await run("edit.paste");
		expect(texts()).toEqual(["One", "Two", "see this"]);
		expect(labels()).toEqual(["•", "•", null]);
		expect(session.state().body[2]).toMatchObject({ style: "Quote" });
		expect(session.state().links).toMatchObject([
			{ paragraph: 3, start: 4, end: 8, address: "https://example.com/a" },
		]);
		const { bytes } = await session.save();
		await session.open([{ name: "again.docx", bytes }]);
		expect(labels()).toEqual(["•", "•", null]);
	});

	test("brings pictures and notes, and gives each a name and a number of its own", async () => {
		await type("Text");
		await run("note.insert-footnote");
		await type("Said here");
		await place(1, 0);
		await run("insert.pictures", { files: [png(40, 20)] });
		await run("select.all");
		await run("edit.copy");
		await openOther();
		await run("edit.paste");
		await run("edit.paste");
		expect(objects()).toEqual(["Picture 1", "Picture 2"]);
		expect(session.state().footnotes.map(({ text }) => text)).toEqual(["Said here", "Said here"]);
		const files = await savedFiles();
		expect(Object.keys(files).filter((path) => path.startsWith("word/media/"))).toHaveLength(1);
		const ids = [...(await savedPart("word/document.xml")).matchAll(/docPr id="(\d+)"/g)];
		expect(new Set(ids.map(([, id]) => id)).size).toBe(2);
	});
});

describe("tables", () => {
	test("whole rows go above the row with the cursor, and Cut takes them away", async () => {
		await insertTable(3);
		await run("table.select", { what: "row", table: 1, row: 1, column: 1 });
		await run("edit.cut");
		expect(cells(0)).toEqual([
			["a2", "b2"],
			["a3", "b3"],
		]);
		await run("text.place", { in: { table: 1, row: 2, column: 1 }, paragraph: 1, offset: 0 });
		await run("edit.paste");
		expect(cells(0)).toEqual([
			["a2", "b2"],
			["a1", "b1"],
			["a3", "b3"],
		]);
	});

	test("cells go over those from the cursor on, and make a table outside of one", async () => {
		await insertTable(3);
		await run("table.select", {
			...{ what: "cell", table: 1, row: 1, column: 1 },
			...{ toRow: 2, toColumn: 1 },
		});
		await run("edit.copy");
		await run("text.place", { in: { table: 1, row: 2, column: 2 }, paragraph: 1, offset: 0 });
		await run("edit.paste");
		expect(cells(0)).toEqual([
			["a1", "b1"],
			["a2", "a1"],
			["a3", "a2"],
		]);
		await place(1);
		await run("edit.paste");
		expect(texts()).toEqual(["[table]", "", "[table]", ""]);
		expect(cells(2)).toEqual([["a1"], ["a2"]]);
	});

	test("cells that do not fit make a table in the cell", async () => {
		await insertTable(2);
		await run("table.select", { what: "table", table: 1, row: 1, column: 1 });
		await run("edit.copy");
		await run("text.place", { in: { table: 1, row: 2, column: 2 }, paragraph: 1, offset: 0 });
		await run("edit.paste");
		expect(cells(0)).toEqual([
			["a1", "b1"],
			["a2", "[table]/b2"],
		]);
	});
});

describe("objects", () => {
	test("a copy of one that is still there floats beside it, and a cut one keeps its name", async () => {
		await run("shape.draw", { shape: "Rectangle", x: 100, y: 200, toX: 200, toY: 300 });
		await run("edit.copy");
		await place(1);
		await run("edit.paste");
		expect(objects()).toEqual(["Rectangle 1", "Rectangle 2"]);
		const [first, second] = session.state().objects;
		expect(second?.left).toBeCloseTo((first?.left ?? 0) + 14.4, 1);
		await run("object.select", { objects: ["Rectangle 1"] });
		await run("edit.cut");
		expect(objects()).toEqual(["Rectangle 2"]);
		await place(1);
		await run("edit.paste");
		expect(objects().toSorted()).toEqual(["Rectangle 1", "Rectangle 2"]);
	});

	test("goes with the text it is anchored in, unless Cut leaves that paragraph", async () => {
		await type("text");
		await run("shape.draw", { shape: "Rectangle", x: 100, y: 200, toX: 200, toY: 300 });
		await run("select.all");
		await run("edit.copy");
		await openOther();
		await run("edit.paste");
		expect(objects()).toEqual(["Rectangle 1"]);
		await run("select.all");
		await run("edit.cut");
		await run("edit.paste");
		expect(objects()).toEqual(["Rectangle 1"]);
		expect(texts()).toEqual(["text"]);
	});

	test("the cursor goes after a pasted picture", async () => {
		await type("ab");
		await place(1, 1);
		await run("edit.paste", { files: [png(40, 20), png(20, 20)] });
		expect(objects()).toEqual(["Picture 1", "Picture 2"]);
		expect(cursor()).toEqual([1, 3]);
		expect(session.state().undo[0]).toBe("Paste");
	});
});

describe("dragging", () => {
	test("goes to another paragraph, whose number the move changes", async () => {
		await type("one\ntwo\nthree\nfour");
		await select(1, 0, 0, 3);
		await run("text.drag", { paragraph: 4, offset: 0 });
		expect(texts()).toEqual(["three", "one", "two", "four"]);
		expect(session.state().selection.ranges).toMatchObject([
			{ paragraph: 2, start: 0, to: 4, end: 0 },
		]);
		await run("edit.undo");
		expect(texts()).toEqual(["one", "two", "three", "four"]);
	});

	test("changes nothing inside the selection", async () => {
		await type("one two three");
		await select(1, 4, 7);
		const { undo } = session.state();
		for (const offset of [4, 5, 7]) await run("text.drag", { paragraph: 1, offset });
		await run("text.drag", { paragraph: 1, offset: 5, copy: true });
		expect(texts()).toEqual(["one two three"]);
		expect(session.state().undo).toEqual(undo);
	});

	test("goes into a cell", async () => {
		await insertTable(1);
		await place(1);
		await type("word here");
		await select(1, 0, 4);
		await run("text.drag", { in: { table: 1, row: 1, column: 1 }, paragraph: 1, offset: 2 });
		expect(cells(0)).toEqual([["a1 word", "b1"]]);
		expect(texts()).toEqual(["[table]", " here"]);
	});
});

test("While changes are tracked, what is cut stays as deleted and what is pasted is inserted", async () => {
	await type("one two\nthree");
	await run("tracking.track-changes", { on: true });
	await select(1, 4, 0, 2);
	await run("edit.cut");
	await place(2, 5);
	await run("edit.paste");
	const changes = session.state().changes.map(({ kind }) => kind);
	expect(new Set(changes)).toEqual(new Set(["Deleted", "Inserted"]));
	await run("tracking.accept-all");
	expect(texts()).toEqual(["one three two", ""]);
});

describe("Markdown", () => {
	const markdown = async (select = "select.all", what = {}) => {
		await run(select, what);
		return run("edit.copy-markdown");
	};

	test("writes marks around words, not around the spaces beside them", async () => {
		await type("one two three");
		await select(1, 3, 8);
		await run("text.bold");
		await select(1, 4, 13);
		await run("text.italic");
		expect(await markdown()).toBe("one ***two*** *three*");
	});

	test("writes links, lists and tables, and leaves no sign to be read as a mark", async () => {
		await type("a*b see\n1. one\nfirst\nsecond");
		await select(1, 4, 7);
		await run("insert.link", { address: "https://example.com/a b" });
		await select(3, 0, 6, 4);
		await run("paragraph.numbering");
		await place(4);
		await type("\t");
		expect(await markdown()).toBe(
			"a\\*b [see](https://example.com/a%20b)\n\n1\\. one\n\n1. first\n    1. second",
		);
		await openOther();
		await insertTable(2);
		await run("text.place", { in: { table: 1, row: 1, column: 1 }, paragraph: 1, offset: 0 });
		await type("x|");
		expect(await markdown("table.select", { what: "table" })).toBe(
			"| x\\|a1 | b1 |\n| --- | --- |\n| a2 | b2 |",
		);
	});

	test("is what Paste then pastes", async () => {
		await type("Title");
		await run("style.apply", { style: "Heading 2" });
		expect(await markdown()).toBe("## Title");
		await openOther();
		await run("edit.paste");
		expect(texts()).toEqual(["## Title"]);
	});
});

test("A document that is only viewed can be copied from and not changed", async () => {
	await type("one two");
	await select(1, 0, 3);
	await run("tracking.mode", { mode: "Viewing" });
	const { disabled } = session.state();
	expect(disabled).toEqual(expect.arrayContaining(["edit.cut", "edit.paste", "text.drag"]));
	expect(disabled).not.toContain("edit.copy");
});

test("Bad input is a problem and changes nothing", async () => {
	await type("one two");
	await select(1, 0, 3);
	const before = session.state();
	const bad = [1e9, null, -1, 0, {}, [], 1e308, true];
	for (const value of bad) {
		await expect(run("edit.paste", { text: value })).rejects.toThrow();
		await expect(run("edit.paste", { html: value })).rejects.toThrow();
	}
	for (const value of [1e9, null, -1, 0, {}, 1e308, true, "x"]) {
		await expect(run("edit.paste", { files: value })).rejects.toThrow();
	}
	for (const value of [1e9, null, -1, {}, [], 1e308, true, ""]) {
		await expect(run("text.drag", { paragraph: 1, offset: value })).rejects.toThrow();
		await expect(run("text.drag", { paragraph: value })).rejects.toThrow();
	}
	await expect(run("text.drag", { paragraph: 1, offset: 7, copy: "x" })).rejects.toThrow();
	await run("edit.paste", { text: "" });
	await run("edit.paste");
	expect(session.state().body).toEqual(before.body);
	expect(session.state().undo).toEqual(before.undo);
	await run("edit.paste", { text: "x".repeat(10_000) });
	expect(texts()[0]).toHaveLength(10_004);
});
