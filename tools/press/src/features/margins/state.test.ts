import { strFromU8, strToU8, unzipSync, zipSync } from "fflate";
import { beforeEach, expect, test } from "vitest";
import { createSession } from "../../headless.ts";
import { currentLayout } from "../../model/state.ts";
import { pageSetupActions } from "./state.ts";

type Session = Awaited<ReturnType<typeof createSession>>;

const COMMANDS = ["layout.margins", "layout.orientation", "layout.size"];

let session: Session;

beforeEach(async () => {
	session = await createSession();
});

/** The parts of the document as it is saved now. */
async function savedParts(): Promise<Record<string, Uint8Array>> {
	return unzipSync((await session.save()).bytes);
}

/** Opens a new document's file with some of its parts rewritten. */
async function openChanged(change: (parts: Record<string, Uint8Array>) => void): Promise<void> {
	const parts = await savedParts();
	change(parts);
	await session.open([{ name: "changed.docx", bytes: zipSync(parts) }]);
}

/** The names of the checked items of each submenu. */
function checkedItems(): string[][] {
	return pageSetupActions(session, session.state()).map(({ submenu = [] }) =>
		submenu.filter((item) => item.checked).map((item) => item.label),
	);
}

test("The submenus check what the section has", async () => {
	expect(checkedItems()).toEqual([["Normal"], ["Portrait"], ["A4"]]);
	await session.run("layout.margins", { preset: "Mirrored" });
	await session.run("layout.orientation", { orientation: "landscape" });
	await session.run("layout.size", { size: "JIS B5" });
	expect(checkedItems()).toEqual([[], ["Landscape"], ["JIS B5"]]);
	await session.run("layout.margins", { preset: "Mirrored" });
	expect(checkedItems()[0]).toEqual(["Mirrored"]);
});

test("Mirrored margins move the text of the even pages to the other side", async () => {
	await session.run("layout.margins", { preset: "Mirrored" });
	await session.run("text.type", { text: "one" });
	await session.run("insert.page-break");
	await session.run("text.type", { text: "two" });
	const lefts = currentLayout().pages.map((page) => page.lines[0]?.left);
	expect(lefts).toEqual([90, 72]);
});

test("Each change is one step that Undo takes back, and turning a turned page is none", async () => {
	const before = session.state().document.sections;
	await session.run("layout.orientation", { orientation: "portrait" });
	expect(session.state().undo).toEqual([]);
	await session.run("layout.margins", { preset: "Mirrored" });
	expect(session.state().undo).toEqual(["Margins"]);
	await session.run("edit.undo");
	expect(session.state().document.sections).toEqual(before);
	expect(session.state().document.mirrorMargins).toBe(false);
});

test("A cursor in a table sets up the section that the table is in", async () => {
	const cell = "<w:tc><w:p><w:r><w:t>cell</w:t></w:r></w:p></w:tc>";
	const table = `<w:tbl><w:tr>${cell}</w:tr></w:tbl>`;
	const section = "<w:p><w:pPr><w:sectPr/></w:pPr></w:p>";
	await openChanged((parts) => {
		const xml = strFromU8(parts["word/document.xml"] ?? new Uint8Array());
		const body = xml.replace("<w:body>", `<w:body>${section}${table}${section}`);
		parts["word/document.xml"] = strToU8(body);
	});
	await session.run("text.place", { in: { table: 1, row: 1, column: 1 } });
	await session.run("layout.margins", { preset: "Narrow" });
	const lefts = session.state().document.sections.map(({ margins }) => margins.left);
	expect(lefts).toEqual([72, 36, 72]);
});

test("A document that came without settings gets them for its mirrored margins", async () => {
	await openChanged((parts) => {
		const path = "word/_rels/document.xml.rels";
		const xml = strFromU8(parts[path] ?? new Uint8Array());
		parts[path] = strToU8(xml.replace(/<Relationship [^>]*settings[^>]*\/>/, ""));
		delete parts["word/settings.xml"];
	});
	await session.run("layout.margins", { preset: "Mirrored" });
	expect(session.state().document.mirrorMargins).toBe(true);
	const settings = (await savedParts())["word/settings.xml"] ?? new Uint8Array();
	expect(strFromU8(settings)).toContain("<w:mirrorMargins/>");
});

test("Bad arguments are a problem and change nothing", async () => {
	for (const value of [undefined, null, "normal", 1e9, {}]) {
		const args = { preset: value, orientation: value, size: value };
		for (const command of COMMANDS) {
			await expect(session.run(command, args)).rejects.toThrow("must be one of");
		}
	}
	expect(session.state().undo).toEqual([]);
});

test("No page can be set up while Viewing", async () => {
	await session.run("tracking.mode", { mode: "Viewing" });
	expect(session.state().disabled).toEqual(expect.arrayContaining(COMMANDS));
	const items = pageSetupActions(session, session.state());
	expect(items.every((item) => item.disabled)).toBe(true);
});
