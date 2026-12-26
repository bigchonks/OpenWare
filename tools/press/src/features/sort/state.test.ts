import type { PressIn } from "@openware/tool-sdk/headless";
import { beforeEach, expect, test } from "vitest";
import { createSession } from "../../headless.ts";

type Session = Awaited<ReturnType<typeof createSession>>;

let session: Session;

beforeEach(async () => {
	session = await createSession();
});

const type = (text: string) => session.run("text.type", { text });
const cell = (row: number, column: number): PressIn => ({ table: 1, row, column });
const cursorIn = (where: PressIn) => session.run("text.place", { in: where });

type Block = ReturnType<Session["state"]>["body"][number];

function textOf(block: Block | undefined): string {
	if (block?.kind !== "paragraph") return "table";
	return block.runs.map(({ text }) => text).join("");
}

const texts = () => session.state().body.map(textOf);

function rows(): string[] {
	const table = session.state().body.find((block) => block.kind === "table");
	return (table?.rows ?? []).map(({ cells }) =>
		cells.map(({ blocks }) => blocks.map(textOf).join(" ")).join(" "),
	);
}

/** Puts a table of three rows and two columns after the text so far. */
async function makeTable(): Promise<void> {
	await session.run("table.insert", { columns: 2, rows: 3 });
	for (const [index, text] of ["Name", "Age", "Zoe", "7", "Amy", "30"].entries()) {
		await cursorIn(cell(Math.floor(index / 2) + 1, (index % 2) + 1));
		await type(text);
	}
}

test("With nothing selected the text up to the nearest table is sorted, and the cursor stays in its paragraph", async () => {
	await type("Plum\nApple\nFig\nCherry");
	await session.run("text.place", { paragraph: 3, offset: 0 });
	await makeTable();
	const before = texts();
	const at = before.indexOf("table");
	await session.run("text.place", { paragraph: 1, offset: 2 });
	expect(await session.run("format.sort")).toBe(at);
	expect(texts()).toEqual([...before.slice(0, at).sort(), ...before.slice(at)]);
	const { cursor } = session.state().selection;
	expect(cursor?.offset).toBe(2);
	expect(texts()[(cursor?.paragraph ?? 0) - 1]).toBe("Plum");
	expect(session.state().undo[0]).toBe("Sort");
	await session.run("edit.undo");
	expect(texts()).toEqual(before);
});

test("Text that is in order already is left without a step to undo", async () => {
	await type("Apple\nPlum");
	const { undo } = session.state();
	expect(await session.run("format.sort")).toBe(2);
	expect(session.state().undo).toEqual(undo);
});

test("Headings take what is under them along", async () => {
	await type("Start\nPlum\nabout plums\nApple\nabout apples\nPart\nof apples");
	const styles = [
		[2, "Heading 1"],
		[4, "Heading 1"],
		[6, "Heading 2"],
	] as const;
	for (const [paragraph, style] of styles) {
		await session.run("text.place", { paragraph, offset: 0 });
		await session.run("style.apply", { style });
	}
	await session.run("text.select", { paragraph: 1, start: 0, to: 4 });
	expect(await session.run("format.sort", { sortBy: "Headings" })).toBe(2);
	const apples = ["Apple", "about apples", "Part", "of apples"];
	expect(texts()).toEqual(["Start", ...apples, "Plum", "about plums"]);
});

test("A header paragraph stays first", async () => {
	await type("Zebras\nPlum\nApple");
	await session.run("select.all");
	expect(await session.run("format.sort", { header: "Header row" })).toBe(2);
	expect(texts()).toEqual(["Zebras", "Apple", "Plum"]);
});

test("A section goes on ending where it ended", async () => {
	await type("Plum\nApple");
	await session.run("text.place", { paragraph: 2, offset: 0 });
	await session.run("layout.section-break", { kind: "next-page" });
	await session.run("layout.orientation", { orientation: "landscape" });
	const sizes = () => session.state().pages.map(({ width }) => width);
	const before = sizes();
	expect(new Set(before).size).toBe(2);
	await session.run("select.all");
	await session.run("format.sort");
	expect(texts().filter((text) => text !== "")).toEqual(["Apple", "Plum"]);
	expect(sizes()).toEqual(before);
});

test("Rows are sorted by a column with a header row, and the cursor goes with its row", async () => {
	await makeTable();
	await cursorIn(cell(2, 2));
	const settings = { sortBy: "Name", header: "Header row" };
	expect(await session.run("format.sort", settings)).toBe(2);
	expect(rows()).toEqual(["Name Age", "Amy 30", "Zoe 7"]);
	expect(session.state().selection.cursor?.in).toEqual(cell(3, 2));
	await session.run("format.sort", { sortBy: "Column 2", type: "Number" });
	expect(rows()).toEqual(["Name Age", "Zoe 7", "Amy 30"]);
});

test("Only the selected cells of a column move where that is asked for", async () => {
	await makeTable();
	await cursorIn(cell(2, 1));
	await expect(session.run("format.sort", { columnOnly: true })).rejects.toThrow(
		"To sort a column only, select its cells in a table first.",
	);
	await session.run("table.select", { what: "column" });
	await session.run("format.sort", { columnOnly: true, header: "Header row" });
	expect(rows()).toEqual(["Name Age", "Amy 7", "Zoe 30"]);
});

test("Arguments that make no sense are problems", async () => {
	await type("b\na");
	const bad = [
		{ sortBy: "Field 2" },
		{ sortBy: "Headings" },
		{ sortBy: "Column 1" },
		{ thenBy: "Field 1" },
		{ thenBy: [null] },
		{ thenBy: [{}, {}, {}] },
		{ separator: "Other", otherSeparator: "" },
		{ language: "Klingon" },
	];
	for (const settings of bad) await expect(session.run("format.sort", settings)).rejects.toThrow();
	expect(texts()).toEqual(["b", "a"]);
	await session.run("format.sort", { language: "French" });
	expect(texts()).toEqual(["a", "b"]);
});
