import { beforeEach, expect, test } from "vitest";
import { createSession } from "../../headless.ts";
import { pageLayout } from "../../model/shown-layout.ts";
import { markerOf, outlineActions, trianglesOn } from "./state.ts";

type Session = Awaited<ReturnType<typeof createSession>>;

let session: Session;

/** Types a line for each of some texts, in the style of the level each is given with, or Normal. */
async function write(...lines: readonly (readonly [string, number?])[]): Promise<void> {
	for (const [at, [text, level]] of lines.entries()) {
		if (at > 0) await session.run("text.type", { text: "\n" });
		const style = level === undefined ? "Normal" : `Heading ${level}`;
		await session.run("style.apply", { style });
		await session.run("text.type", { text });
	}
}

/** The body's paragraphs and tables. */
const blocks = () =>
	session.state().body.map((block) => {
		if (block.kind === "table") return { name: "table", folded: false, style: "" };
		const { runs, folded, style } = block;
		return { name: runs.map((run) => run.text).join(""), folded, style };
	});

const body = () => blocks().map(({ name }) => name);
const styles = () => blocks().map(({ style }) => style.replace("Heading ", ""));
/** The texts of the paragraphs that show, as one word. */
const shown = () =>
	blocks()
		.filter(({ folded }) => !folded)
		.map(({ name }) => name)
		.join("");
const cursor = () => session.state().selection.cursor;
const place = (paragraph: number) => session.run("text.place", { paragraph, offset: 0 });
const isDisabled = (command: string) => session.state().disabled.includes(command);
/** The names of the items of a submenu that are checked. */
const checkedIn = (name: string) => {
	const { menu } = outlineActions(session, session.state());
	const items = menu.find(({ label }) => label === name)?.submenu ?? [];
	return items.filter(({ checked }) => checked).map(({ label }) => label);
};

beforeEach(async () => {
	session = await createSession();
	await write(["o"], ["A", 1], ["a"], ["B", 2], ["b"], ["C", 3], ["c"], ["D", 1], ["d"]);
});

test("Outline view has its menu first, and its own commands only there", async () => {
	const own = ["outline.close", "outline.text-formatting", "outline.first-line-only"];
	expect(own.every(isDisabled)).toBe(true);
	expect(session.state().menus[0]).toBe("File");
	await session.run("view.outline");
	expect(session.state().menus.slice(0, 2)).toEqual(["Outline", "File"]);
	expect(own.some(isDisabled)).toBe(false);
	expect(["format.paragraph", "insert.page-number"].every(isDisabled)).toBe(true);
	await place(2);
	await session.run("outline.collapse");
	await session.run("outline.close");
	expect(session.state().view).toBe("print-layout");
	expect(shown()).toBe("oADd");
});

test("Levels end at Heading 1 and Heading 9, and changes that make none are no steps", async () => {
	await place(2);
	const { undo } = session.state();
	await session.run("outline.promote");
	expect(session.state().undo).toEqual(undo);
	await session.run("outline.set-level", { level: 9 });
	await session.run("outline.demote");
	expect(styles()[1]).toBe("9");
	await session.run("edit.undo");
	expect(styles()[1]).toBe("1");
	for (const level of [0, 10, 1.5, "all", undefined]) {
		await expect(session.run("outline.set-level", { level })).rejects.toThrow("1 to 9, or body");
	}
});

test("Text takes its level from the heading before it, and stays under one that moves", async () => {
	await place(1);
	await session.run("outline.demote");
	expect(styles()[0]).toBe("1");
	await session.run("text.select", { paragraph: 4, start: 0, to: 5, end: 1 });
	await session.run("outline.demote");
	expect(styles().slice(3, 5)).toEqual(["3", "Normal"]);
});

test("A collapsed heading takes the headings under it along to other levels", async () => {
	await place(4);
	await session.run("outline.collapse");
	await session.run("outline.demote");
	expect(styles()).toEqual(["Normal", "1", "Normal", "3", "Normal", "4", "Normal", "1", "Normal"]);
	expect(shown()).toBe("oAaBDd");
	await session.run("outline.expand");
	await session.run("outline.promote");
	expect(styles()[5]).toBe("4");
});

test("A list item changes the level of its list", async () => {
	await place(3);
	await session.run("paragraph.bullets");
	await session.run("outline.demote");
	const level = () => {
		const block = session.state().body[2];
		return block?.kind === "paragraph" ? block.list?.level : undefined;
	};
	const deeper = level();
	await session.run("outline.promote");
	expect(styles()[2]).not.toBe("2");
	expect(deeper).toBe((level() ?? 0) + 1);
});

test("Paragraphs move past those that show, with the cursor in them", async () => {
	await session.run("text.select", { paragraph: 2, start: 0, to: 3, end: 1 });
	await session.run("outline.move-up");
	expect(body().join("")).toBe("AaoBbCcDd");
	expect(session.state().selection.text).toBe("A\na");
	await session.run("outline.move-up");
	expect(body().join("")).toBe("AaoBbCcDd");
	await place(6);
	await session.run("outline.show-level", { level: 2 });
	expect(cursor()?.paragraph).toBe(4);
	await session.run("outline.move-down");
	expect(body().join("")).toBe("AaoDdBbCc");
	expect(cursor()?.paragraph).toBe(6);
	await session.run("outline.move-down");
	expect(body().join("")).toBe("AaoDdBbCc");
	await session.run("edit.undo");
	expect(body().join("")).toBe("AaoBbCcDd");
});

test("Paragraphs move past a table, and the document goes on ending in a paragraph", async () => {
	await place(9);
	await session.run("table.insert", { columns: 2, rows: 3 });
	const [table] = body().flatMap((name, index) => (name === "table" ? [index] : []));
	await place(9);
	expect(table).toBe(8);
	await session.run("outline.move-up");
	expect(body().indexOf("table")).toBe(9);
	expect(body().at(-1)).not.toBe("table");
});

test("Selected rows move together, and merged ones not at all", async () => {
	await place(3);
	await session.run("table.insert", { columns: 1, rows: 4 });
	const cell = (row: number) => ({ table: 1, row, column: 1 });
	for (const row of [1, 2, 3, 4]) {
		await session.run("text.place", { in: cell(row), paragraph: 1, offset: 0 });
		await session.run("text.type", { text: `${row}` });
	}
	const rows = () => {
		const table = session.state().body.find((block) => block.kind === "table");
		return JSON.stringify(table)
			.match(/"text":"(\d)"/g)
			?.map((text) => text.at(-2))
			.join("");
	};
	await session.run("table.select", { table: 1, row: 2, column: 1, toRow: 3 });
	await session.run("outline.move-up");
	expect(rows()).toBe("2314");
	await session.run("outline.move-up");
	expect(rows()).toBe("2314");
	await session.run("outline.move-down");
	await session.run("outline.move-down");
	expect(rows()).toBe("1423");
	await session.run("table.merge-cells");
	await expect(session.run("outline.move-up")).rejects.toThrow("cannot be moved");
});

test("Expand and Collapse are for the heading at the cursor, or for all", async () => {
	await place(3);
	expect(["outline.expand", "outline.collapse"].every(isDisabled)).toBe(true);
	await place(2);
	await session.run("outline.collapse");
	expect(isDisabled("outline.collapse")).toBe(true);
	await session.run("outline.expand");
	expect(shown()).toBe("oAaBbCcDd");
	await place(7);
	await session.run("outline.collapse", { all: true });
	expect(shown()).toBe("oAD");
	expect(cursor()?.paragraph).toBe(2);
	await session.run("outline.expand");
	expect(shown()).toBe("oAaBD");
	await session.run("outline.expand", { all: true });
	expect(shown()).toBe("oAaBbCcDd");
	expect(session.state().undo).not.toContain("Collapse");
});

test("Show Level hides the start of the document in Outline view alone", async () => {
	expect(checkedIn("Show Level")).toEqual(["All Levels"]);
	await session.run("outline.show-level", { level: 2 });
	expect(checkedIn("Show Level")).toEqual(["Level 2"]);
	expect(shown()).toBe("oABD");
	await session.run("view.outline");
	await place(2);
	await session.run("outline.show-level", { level: 2 });
	expect(shown()).toBe("ABD");
	await session.run("outline.show-level", { level: "all" });
	expect(shown()).toBe("oAaBbCcDd");
	await expect(session.run("outline.show-level", { level: "body" })).rejects.toThrow("or all");
});

test("A document without headings shows all its text at every level", async () => {
	session = await createSession();
	await write(["x"], ["y"]);
	await session.run("view.outline");
	await session.run("outline.show-level", { level: 1 });
	expect(shown()).toBe("xy");
});

test("The cursor passes over hidden text, and going into it shows it", async () => {
	await place(2);
	await session.run("outline.collapse");
	await session.run("text.move", { to: "line-down" });
	expect(cursor()?.paragraph).toBe(8);
	await session.run("text.move", { to: "character-left" });
	expect(cursor()?.paragraph).toBe(2);
	await place(7);
	expect(shown()).toBe("oAaBbCcDd");
});

test("The level of the selected paragraphs is checked in the menu", async () => {
	await place(6);
	expect(checkedIn("Outline Level")).toEqual(["Level 3"]);
	await place(7);
	expect(checkedIn("Outline Level")).toEqual(["Body Text"]);
	await session.run("select.all");
	expect(checkedIn("Outline Level")).toEqual([]);
});

test("Show First Line Only cuts body text, and marks it", async () => {
	await place(3);
	await session.run("text.type", { text: "many words ".repeat(60) });
	await session.run("view.outline");
	const lines = () => pageLayout().pages[0]?.body.lines ?? [];
	const all = lines().length;
	expect(all).toBeGreaterThan(9);
	await session.run("outline.first-line-only");
	expect(lines()).toHaveLength(9);
	const markers = lines().map(markerOf);
	expect(markers.filter((marker) => marker?.isCut)).toHaveLength(1);
	expect(markers.flatMap((marker) => marker?.heading?.text ?? [])).toEqual(["A", "B", "C", "D"]);
	await session.run("outline.first-line-only", { on: false });
	expect(lines()).toHaveLength(all);
});

test("Headings with text under them have triangles, but in Outline view", async () => {
	expect(trianglesOn(0).map(({ heading }) => heading.text)).toEqual(["A", "B", "C", "D"]);
	await session.run("view.outline");
	expect(trianglesOn(0)).toEqual([]);
});

test("Right-clicking a heading offers to expand or collapse it", async () => {
	const offered = () => outlineActions(session, session.state()).context();
	await place(3);
	expect(offered()).toEqual([]);
	await place(2);
	const items = offered()[0]?.submenu ?? [];
	expect(items.map(({ label, disabled }) => [label, disabled])).toEqual([
		["Expand Heading", true],
		["Collapse Heading", false],
		["Expand All Headings", true],
		["Collapse All Headings", false],
	]);
});
