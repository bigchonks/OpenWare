import { strFromU8, strToU8, unzipSync, zipSync } from "fflate";
import { beforeEach, describe, expect, test } from "vitest";
import { createSession } from "../../headless.ts";
import { currentLayout } from "../../model/state.ts";
import {
	chosenPreset,
	columnsAction,
	mostCount,
	openedColumns,
	withCount,
	withEqualWidth,
	withPreset,
	withTypedColumn,
} from "./state.ts";

type Session = Awaited<ReturnType<typeof createSession>>;

const MAIN = "word/document.xml";
const WORDS = "one two three four five six seven eight nine ten ".repeat(12).trim();

let session: Session;

beforeEach(async () => {
	session = await createSession();
});

const sections = () => session.state().document.sections;
const stretches = () => sections().map(({ first, last }) => [first, last]);
const texts = () =>
	session
		.state()
		.body.map((block) =>
			block.kind === "table" ? "table" : block.runs.map(({ text }) => text).join(""),
		);
const page = (number = 1) => currentLayout().pages[number - 1];

const type = (text: string) => session.run("text.type", { text });
const select = (paragraph: number, start: number, to: number, end: number) =>
	session.run("text.select", { paragraph, start, to, end });
const custom = (args: Record<string, unknown>) => session.run("layout.custom-columns", args);

/** The left edges of the lines of a page, each once, from left to right. */
function lefts(number = 1): number[] {
	const edges = page(number)?.body.lines.map(({ left }) => Math.round(left)) ?? [];
	return [...new Set(edges)].sort((one, other) => one - other);
}

/** The width that the lines at each left edge were broken in. */
function widthsByLeft(): Map<number, Set<number>> {
	const widths = new Map<number, Set<number>>();
	for (const { left, box } of page()?.body.lines ?? []) {
		const own = widths.get(Math.round(left)) ?? new Set();
		widths.set(Math.round(left), own.add(Math.round(box.columnWidth)));
	}
	return widths;
}

/** Reopens the document with its main part rewritten. */
async function rewrite(change: (xml: string) => string): Promise<void> {
	const parts = unzipSync((await session.save()).bytes);
	const xml = change(strFromU8(parts[MAIN] ?? new Uint8Array()));
	await session.open([
		{ name: "changed.docx", bytes: zipSync({ ...parts, [MAIN]: strToU8(xml) }) },
	]);
}

describe("Text in columns", () => {
	test("Each column breaks its lines to its own width, also in the middle of a paragraph", async () => {
		await type(Array.from({ length: 14 }, () => WORDS).join("\n"));
		await session.run("layout.columns", { preset: "Left" });
		expect(widthsByLeft()).toEqual(
			new Map([
				[72, new Set([127])],
				[234, new Set([289])],
			]),
		);
		const starts = page()?.body.lines.map(({ box }) => box.line) ?? [];
		for (const [at, line] of starts.entries()) {
			const next = starts[at + 1];
			if (next !== undefined && next.start > 0) expect(next.start).toBe(line.end);
		}
	});

	test("Columns of two widths end level before a continuous section", async () => {
		await type(`${WORDS}\n${WORDS}\n${WORDS}\nend`);
		await select(1, 0, 3, WORDS.length);
		await session.run("layout.columns", { preset: "Right" });
		const ends = new Map<number, number>();
		for (const { box, left, top } of page()?.body.lines ?? []) {
			if (box.block.number < 4) ends.set(Math.round(left), top + box.height);
		}
		expect(ends.size).toBe(2);
		const [first = 0, second = 0] = [...ends.values()];
		expect(Math.abs(first - second)).toBeLessThan(60);
		const last = page()?.body.lines.at(-1);
		expect(last?.top).toBeGreaterThan(Math.max(first, second) - 1);
	});

	test("A line between columns stands in the middle of the space, as long as the text", async () => {
		await type(`${WORDS}\nend`);
		await custom({ count: 2, lineBetween: true });
		const [line] = page()?.columnLines ?? [];
		expect(line?.left).toBeCloseTo(72 + 207.95 + 17.7, 1);
		expect(line?.top).toBeCloseTo(72, 1);
		expect(line?.height).toBeGreaterThan(50);
		expect(page()?.columnLines).toHaveLength(1);
		await custom({ count: 1 });
		expect(page()?.columnLines).toEqual([]);
	});

	test("A section that starts a new column goes beside the one before, and on a new page after the last", async () => {
		await type("one\ntwo\nthree");
		await session.run("layout.columns", { preset: "Two" });
		await session.run("text.place", { paragraph: 2, offset: 0 });
		await custom({ count: 2, applyTo: "This point forward", startNewColumn: true });
		expect(stretches()).toEqual([
			[1, 1],
			[2, 3],
		]);
		expect(session.state().pages).toHaveLength(1);
		expect(lefts()).toEqual([72, 315]);
		await session.run("text.place", { paragraph: 3, offset: 0 });
		await custom({ count: 2, applyTo: "This point forward", startNewColumn: true });
		expect(session.state().pages).toHaveLength(2);
	});
});

describe("What the columns are for", () => {
	test("Part of a paragraph is parted from the rest and stays selected", async () => {
		await type("one two three");
		await select(1, 4, 1, 7);
		await session.run("layout.columns", { preset: "Two" });
		expect(texts()).toEqual(["one ", "two", " three"]);
		expect(sections().map(({ columns }) => columns.length)).toEqual([1, 2, 1]);
		const [range] = session.state().selection.ranges;
		expect(range).toMatchObject({ paragraph: 2, start: 0, to: 2, end: 3 });
		await session.run("edit.undo");
		expect(texts()).toEqual(["one two three"]);
	});

	test("Text in a section of its own already gets no other", async () => {
		await type("one\ntwo\nthree");
		await select(2, 0, 3, 0);
		await session.run("layout.columns", { preset: "Two" });
		await select(2, 0, 2, 3);
		await session.run("layout.columns", { preset: "Three" });
		expect(sections().map(({ columns }) => columns.length)).toEqual([1, 3, 1]);
		await session.run("select.all");
		await session.run("layout.columns", { preset: "One" });
		expect(sections().map(({ columns }) => columns.length)).toEqual([1, 1, 1]);
	});

	test("A table before the selected text stays out of its section", async () => {
		await type("one\ntwo");
		await session.run("text.place", { paragraph: 2, offset: 0 });
		await session.run("table.insert", { columns: 2, rows: 1 });
		const paragraph = texts().filter((text) => text !== "table").length;
		await select(paragraph, 0, paragraph, 3);
		await session.run("layout.columns", { preset: "Two" });
		expect(texts()).toEqual(["one", "table", "", "two"]);
		expect(sections().map(({ columns }) => columns.length)).toEqual([1, 2]);
	});

	test("Selected text needs a selection, and a list needs a column for each", async () => {
		await expect(custom({ applyTo: "Selected text" })).rejects.toThrow("Select the text");
		await expect(custom({ count: 2, equalWidth: false, columns: [{}] })).rejects.toThrow("list");
		expect(session.state().undo).toEqual([]);
	});
});

test("A file with too many columns or impossible widths opens with what makes sense", async () => {
	const damaged = `<w:cols w:equalWidth="0">${'<w:col w:w="-9" w:space="-4"/>'.repeat(90)}</w:cols>`;
	await rewrite((xml) => xml.replace(/<w:cols[^>]*\/>/, damaged));
	expect(sections()[0]?.columns).toHaveLength(45);
	await rewrite((xml) => xml.replace(/<w:cols.*<\/w:cols>/, '<w:cols w:num="99999999"/>'));
	expect(sections()[0]?.columns).toHaveLength(45);
});

describe("The dialog and the menu", () => {
	const checked = () =>
		columnsAction(session, session.state())
			.submenu?.filter((item) => item.checked)
			.map(({ label }) => label);

	test("The menu checks the preset that the section has", async () => {
		expect(checked()).toEqual(["One"]);
		await session.run("layout.columns", { preset: "Right" });
		expect(checked()).toEqual(["Right"]);
		await custom({ count: 4 });
		expect(checked()).toEqual([]);
	});

	test("Typing one width changes the others so that they fill the text's width", () => {
		const fills = (settings: ReturnType<typeof openedColumns>) =>
			settings.columns.reduce((sum, { width, spacing }) => sum + width + spacing, 0);
		const two = withPreset(openedColumns(), "Two");
		const equal = withTypedColumn(two, { at: 0, width: 200 });
		expect(equal.spacing).toBeCloseTo(51.3, 1);
		const own = withTypedColumn(withEqualWidth(withCount(two, 3), false), { at: 1, width: 200 });
		expect(own.columns[1]?.width).toBe(200);
		expect([fills(equal), fills(own)].map((width) => width.toFixed(1))).toEqual(["451.3", "451.3"]);
		expect(chosenPreset(withPreset(two, "Left"))).toBe("Left");
		expect(chosenPreset(own)).toBeUndefined();
		expect(mostCount(two)).toBe(6);
	});
});
