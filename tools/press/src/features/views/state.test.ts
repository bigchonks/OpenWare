import { strFromU8, unzipSync } from "fflate";
import { beforeEach, expect, test } from "vitest";
import { createSession } from "../../headless.ts";
import { shownLayout } from "../../model/shown-layout.ts";

type Session = Awaited<ReturnType<typeof createSession>>;

/** The commands that stay in Read Mode as they only go somewhere in the document, select or search. */
const GOING =
	/^(text\.(place|select|move)|select\.|object\.select|arrange\.align-to-(page|margin)|table\.select|edit\.(find-pane|search|find|reading-highlight$|go-to|browse-)|bookmark\.(go-to|list)$|outline\.(go-to|select)-|note\.(next|previous)-|tracking\.(next$|previous|select))/;

/** The others that stay in Read Mode: they change nothing of the document, or close it. */
const HARMLESS =
	/^(open|save|file\.(new|print|send-to|statistics)|dialog\.settings|format\.copy-formatting|tracking\.mode|review\.(word-count|next-misspelling|spelling-suggestions)|view\.)/;

let session: Session;

beforeEach(async () => {
	session = await createSession();
});

const type = (text: string) => session.run("text.type", { text });

async function typeParagraphs(count: number): Promise<void> {
	const sentence = "The quick brown fox jumps over the lazy dog. ".repeat(4);
	await type(Array.from({ length: count }, () => sentence).join("\n"));
}

test("Web Layout and Draft lay all of the text out on one page, past its breaks", async () => {
	await typeParagraphs(30);
	await session.run("insert.page-break");
	await type("Last");
	expect(shownLayout().pages.length).toBeGreaterThan(2);
	const printed = session.state().pages;
	for (const view of ["view.web-layout", "view.draft"]) {
		await session.run(view);
		const { pages, frame } = shownLayout();
		expect(pages).toHaveLength(1);
		const [page] = pages;
		const last = page?.lines.at(-1);
		expect(page?.height).toBeGreaterThan((last?.top ?? 0) + (last?.box.height ?? 0));
		expect(page?.height).toBeGreaterThan(frame?.height ?? 0);
		expect(session.state().pages).toEqual(printed);
	}
});

test("Lines wrap to the window in Web Layout and as on paper in Draft", async () => {
	await typeParagraphs(1);
	const ends = () => shownLayout().pages[0]?.lines.map(({ box }) => box.line.end);
	const printed = ends();
	await session.run("view.draft");
	expect(ends()).toEqual(printed);
	await session.run("view.web-layout");
	expect(ends()?.length).toBeLessThan(printed?.length ?? 0);
});

test("Page Down moves by the height of the window where a view has one page", async () => {
	await typeParagraphs(60);
	await session.run("view.web-layout");
	await session.run("text.move", { to: "document-start" });
	await session.run("text.move", { to: "page-down" });
	const { cursor } = session.state().selection;
	expect(cursor?.paragraph).toBeGreaterThan(5);
	expect(cursor?.paragraph).toBeLessThan(40);
	await session.run("text.move", { to: "page-up" });
	expect(session.state().selection.cursor).toMatchObject({ paragraph: 1, offset: 0 });
});

test("Another view leaves the header that is edited, and editing one shows the pages", async () => {
	await type("Body");
	await session.run("header.edit");
	await session.run("view.web-layout");
	expect(session.state().selection.cursor).toMatchObject({ in: null, paragraph: 1, offset: 4 });
	await session.run("header.edit");
	expect(session.state()).toMatchObject({ view: "print-layout" });
	expect(session.state().selection.cursor?.in).toEqual({ header: "primary", section: 1 });
});

test("Read Mode disables every command that changes the document", async () => {
	await type("Text");
	await session.run("view.read-mode");
	const { disabled } = session.state();
	const enabled = session.commands().filter((id) => !disabled.includes(id));
	expect(enabled.filter((id) => !GOING.test(id) && !HARMLESS.test(id))).toEqual([]);
	expect(session.state().pressed).toEqual(["Align Left", "Read Mode"]);
	await session.run("view.read-mode", { on: false });
	expect(session.state()).toMatchObject({ view: "print-layout", reading: null });
});

test("Read Mode opens on the cursor's screen, and other settings keep the text that is read", async () => {
	await typeParagraphs(60);
	await session.run("view.read-mode");
	const reading = () => session.state().reading;
	const { screens = 0 } = reading() ?? {};
	expect(reading()?.screen).toBe(screens);
	await session.run("view.read-screen", { to: 3 });
	const top = () => shownLayout().pages[(reading()?.screen ?? 0) - 1];
	const first = top()?.lines[0]?.box.block.number ?? 0;
	await session.run("view.read-options", { columnWidth: "narrow" });
	expect(reading()?.screens).toBeGreaterThan(screens);
	expect(top()?.lines.map(({ box }) => box.block.number)).toContain(first);
	await session.run("view.read-options", { layout: "paper" });
	expect(reading()?.screens).toBe(session.state().pages.length);
});

test("A screen that is not there is a problem, and one past the end does nothing", async () => {
	await session.run("view.read-screen", { to: 99 });
	expect(session.state().problem).toBeNull();
	await session.run("view.read-mode");
	await session.run("view.read-screen", { to: "next" });
	expect(session.state().reading?.screen).toBe(1);
	for (const to of [0, 2, 1e9, 1.5, null, "last", {}]) {
		await expect(session.run("view.read-screen", { to })).rejects.toThrow("to must be");
	}
	expect(session.state().reading?.screen).toBe(1);
});

test("The settings say the view a file is saved in, but for Print Layout", async () => {
	const settings = async () =>
		strFromU8(unzipSync((await session.save()).bytes)["word/settings.xml"] ?? new Uint8Array());
	await session.run("view.web-layout");
	expect(session.state().document.unsaved).toBe(false);
	expect(await settings()).toContain('<w:view w:val="web"/>');
	await session.run("view.read-mode");
	expect(await settings()).toContain('<w:view w:val="web"/>');
	await session.run("view.print-layout");
	expect(await settings()).not.toContain("w:view");
});
