import type { HeadlessPlatform } from "@openware/tool-sdk/headless";
import { strFromU8, strToU8, unzipSync, zipSync } from "fflate";
import { beforeEach, describe, expect, test } from "vitest";
import { createSession } from "../../headless.ts";
import { currentLayout } from "../../model/state.ts";
import { appliedChoices } from "./state.ts";

type Session = Awaited<ReturnType<typeof createSession>>;

const SETUP = "layout.page-setup";
const DEFAULT = "layout.page-setup-default";

let session: Session;

beforeEach(async () => {
	session = await createSession();
});

const setUp = (args: Record<string, unknown>) => session.run(SETUP, args);
const type = (text: string) => session.run("text.type", { text });
const pages = () => session.state().pages;
const section = (number = 1) => session.state().document.sections[number - 1];
const lines = (page = 1) => currentLayout().pages[page - 1]?.body.lines ?? [];

/** The height between the top margin and the first line, and between the last line and the bottom margin. */
function roomRound(): [number, number] {
	const [first, last] = [lines()[0], lines().at(-1)];
	const end = (last?.top ?? 0) + (last?.box.height ?? 0);
	return [Math.round((first?.top ?? 0) - 72), Math.round(841.9 - 72 - end)];
}

async function savedPart(path: string): Promise<string> {
	const parts = unzipSync((await session.save()).bytes);
	return strFromU8(parts[path] ?? new Uint8Array());
}

/** A device whose scratch storage keeps what is written to it. */
function device(): HeadlessPlatform {
	const files = new Map<string, Uint8Array>();
	return {
		scratch: {
			read: async (path: string) => files.get(path) ?? null,
			write: async (path: string, data: Uint8Array) => void files.set(path, data),
			remove: async (path: string) => void files.delete(path),
			list: async () => [],
		},
	} as unknown as HeadlessPlatform;
}

describe("The gutter", () => {
	test("It moves the text from the left edge, or down from the top one, and is no part of the margins", async () => {
		await type("one");
		await setUp({ gutter: 20 });
		expect(lines()[0]?.left).toBeCloseTo(92);
		expect(section()?.columns[0]?.width).toBeCloseTo(595.3 - 164);
		await setUp({ gutterPosition: "Top" });
		expect(lines()[0]?.left).toBeCloseTo(72);
		expect(lines()[0]?.top).toBeCloseTo(92);
		expect(pages()[0]?.margins).toEqual({ top: 72, bottom: 72, left: 72, right: 72 });
		expect(await savedPart("word/settings.xml")).toContain("<w:gutterAtTop/>");
	});

	test("Facing pages have it at the inside", async () => {
		await type("one");
		await session.run("insert.page-break");
		await type("two");
		await setUp({ gutter: 20, gutterPosition: "Top", multiplePages: "Mirror margins", left: 90 });
		expect(currentLayout().pages.map((page) => page.body.lines[0]?.left)).toEqual([110, 72]);
		expect(await savedPart("word/settings.xml")).not.toContain("gutterAtTop");
	});
});

describe("Vertical alignment", () => {
	beforeEach(() => type("one\ntwo\nthree"));

	test("The text stands in the middle, at the bottom or from margin to margin", async () => {
		const [, room] = roomRound();
		await setUp({ verticalAlignment: "Centre" });
		const [above, below] = roomRound();
		expect(Math.abs(above - below)).toBeLessThanOrEqual(1);
		await setUp({ verticalAlignment: "Bottom" });
		expect(roomRound()).toEqual([room, 0]);
		await setUp({ verticalAlignment: "Justified" });
		expect(roomRound()).toEqual([0, 0]);
		await setUp({ verticalAlignment: "Top" });
		expect(roomRound()).toEqual([0, room]);
		expect(await savedPart("word/document.xml")).not.toContain("w:vAlign");
	});

	test("Footnotes stay at the foot of the page", async () => {
		await session.run("note.insert-footnote");
		const before = currentLayout().pages[0]?.notes[0]?.top;
		await setUp({ verticalAlignment: "Centre" });
		expect(currentLayout().pages[0]?.notes[0]?.top).toBeCloseTo(before ?? 0);
	});
});

describe("Pages that share a sheet", () => {
	test("Two pages are the halves of a standing sheet, one below the other", async () => {
		await type("one");
		await session.run("insert.page-break");
		await setUp({ multiplePages: "2 pages per sheet" });
		expect(pages().map(({ width, height }) => [width, height])).toEqual([
			[595.3, 420.95],
			[595.3, 420.95],
		]);
		await session.run("layout.size", { size: "Letter" });
		expect(pages()[0]).toMatchObject({ width: 612, height: 396 });
		const shown = await session.run("dialog.settings", { command: SETUP });
		expect(shown).toMatchObject({ paperSize: "Letter", width: 612, height: 792 });
		await setUp({ multiplePages: "Normal" });
		expect(pages()[0]).toMatchObject({ width: 612, height: 792 });
	});

	test("A setting for the document reaches the sections that the others leave alone", async () => {
		await type("one");
		await session.run("layout.section-break", { kind: "next-page" });
		await setUp({ multiplePages: "Book fold", top: 50, applyTo: "This section" });
		expect(session.state().document.sections.map(({ margins }) => margins.top)).toEqual([72, 50]);
		expect(pages().map(({ width }) => width)).toEqual([420.95, 420.95]);
	});
});

describe("What it applies to", () => {
	test("Each section keeps what is left out, and an unchanged setup is no step of Undo", async () => {
		await type("one");
		await session.run("layout.section-break", { kind: "next-page" });
		await setUp({ left: 100 });
		await setUp({ top: 80, applyTo: "Whole document" });
		const margins = session.state().document.sections.map((each) => each.margins);
		expect(margins.map(({ left, top }) => [left, top])).toEqual([
			[72, 80],
			[100, 80],
		]);
		const { undo } = session.state();
		await setUp({ top: 80 });
		expect(session.state().undo).toEqual(undo);
	});

	test("Selected text needs a selection, and a header has none to part", async () => {
		await type("one");
		await expect(setUp({ applyTo: "Selected text" })).rejects.toThrow("Select the text");
		expect(appliedChoices()).toContain("This point forward");
		await session.run("header.edit");
		expect(appliedChoices()).toEqual(["Whole document", "This section"]);
		await expect(setUp({ applyTo: "This point forward" })).rejects.toThrow();
	});

	test("A header that is edited gives way to the one its page shows", async () => {
		await session.run("header.edit");
		await setUp({ firstPage: true });
		expect(session.state().selection).toMatchObject({
			cursor: { in: { header: "first", section: 1 } },
		});
	});
});

describe("The default for new documents", () => {
	test("It asks first, and then holds in later sessions of the device", async () => {
		const platform = device();
		session = await createSession(platform);
		const settings = { orientation: "Landscape", left: 90, multiplePages: "Mirror margins" };
		await expect(session.run(DEFAULT, { settings })).rejects.toThrow("Do you want new documents");
		expect(session.state().undo).toEqual([]);
		await session.run(DEFAULT, { settings, confirm: true });
		expect(section()?.orientation).toBe("landscape");
		session = await createSession(platform);
		await session.run("file.new");
		expect(section()).toMatchObject({ orientation: "landscape", width: 841.9 });
		expect(section()?.margins.left).toBe(90);
		expect(session.state().document.mirrorMargins).toBe(true);
	});
});

test("Bad settings are a problem and change nothing", async () => {
	const bad = [
		{ top: 1e12 },
		{ left: "wide" },
		{ gutter: -1 },
		{ width: Number.NaN },
		{ multiplePages: null },
		{ applyTo: 3 },
		{ firstPage: "yes" },
	];
	for (const settings of bad) {
		await expect(setUp(settings)).rejects.toThrow();
		await expect(session.run(DEFAULT, { settings, confirm: true })).rejects.toThrow();
	}
	await expect(session.run(DEFAULT, { settings: 4 })).rejects.toThrow();
	expect(session.state().undo).toEqual([]);
});

test("A file with a gutter wider than its page still opens", async () => {
	const parts = unzipSync((await session.save()).bytes);
	const xml = strFromU8(parts["word/document.xml"] ?? new Uint8Array());
	const broken = xml.replace(/w:gutter="0"/, 'w:gutter="99999999"');
	const bytes = zipSync({ ...parts, "word/document.xml": strToU8(broken) });
	await session.open([{ name: "broken.docx", bytes }]);
	expect(section()?.gutter).toBe(1584);
	expect(pages()).toHaveLength(1);
});

test("No page can be set up in Web Layout or while Viewing", async () => {
	await session.run("view.web-layout");
	expect(session.state().disabled).toEqual(expect.arrayContaining([SETUP, DEFAULT]));
	await session.run("view.print-layout");
	await session.run("tracking.mode", { mode: "Viewing" });
	expect(session.state().disabled).toEqual(expect.arrayContaining([SETUP, DEFAULT]));
});
