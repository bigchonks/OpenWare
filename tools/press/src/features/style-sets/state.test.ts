// @vitest-environment node
// jsdom has a TextEncoder of another realm, whose bytes are no Uint8Array of the tests.

import { createFakePlatform } from "@openware/tool-sdk/testing";
import { strFromU8, unzipSync } from "fflate";
import { beforeEach, expect, test } from "vitest";
import { createSession } from "../../headless.ts";

const APPLY = "design.style-set";
const SAVE = "design.save-style-set";
const DELETE = "design.delete-style-set";
const RESET = "design.reset-style-set";
const SPACING = "design.paragraph-spacing";
const PATH = "style-sets.json";

type Session = Awaited<ReturnType<typeof createSession>>;

let session: Session;

beforeEach(async () => {
	session = await createSession();
});

const styleSet = (of = session) => of.state().document.styleSet;

function firstParagraph(of = session) {
	const [block] = of.state().body;
	if (block?.kind !== "paragraph") throw new Error("The document starts with no paragraph");
	return block;
}

async function styles(): Promise<string> {
	const parts = unzipSync((await session.save()).bytes);
	return strFromU8(parts["word/styles.xml"] ?? new Uint8Array());
}

/** The w:style with an id in the saved document. */
async function saved(id: string): Promise<string> {
	return (
		(await styles()).match(new RegExp(`<w:style [^>]*w:styleId="${id}".*?</w:style>`))?.[0] ?? ""
	);
}

test("Each built-in set is one step of Undo, and choosing it again is none", async () => {
	await session.run(APPLY, { set: "Openware" });
	expect(session.state().undo).toEqual([]);
	for (const set of ["Ledger", "Broadsheet", "Banner", "Manuscript", "Memo", "Capitals"]) {
		await session.run(APPLY, { set });
		expect(styleSet()).toBe(set);
	}
	await session.run(APPLY, { set: "Capitals" });
	expect(session.state().undo).toHaveLength(6);
	await session.run("edit.undo");
	expect(styleSet()).toBe("Memo");
	expect(firstParagraph().mark.size).toBe(10);
});

test("Banner shades its headings and Capitals spaces them, their character styles alike", async () => {
	await session.run(APPLY, { set: "Banner" });
	expect(await saved("Heading1")).toMatch(/<w:shd [^>]*w:themeFill="accent1"/);
	expect(await saved("Heading2")).toMatch(/w:themeFill="accent1" w:themeFillTint="33"/);
	expect(await saved("Heading1Char")).toContain('w:themeColor="background1"');
	await session.run(APPLY, { set: "Capitals" });
	expect(await saved("Heading1")).not.toContain("w:shd");
	expect(await saved("Heading1Char")).toMatch(/<w:caps\/>.*<w:spacing w:val="20"\/>/);
});

test("Styles of the user's stay, and built-in ones that were modified go back", async () => {
	await session.run("text.type", { text: "Plan" });
	await session.run("style.create", { name: "Mine", font: { size: 31 } });
	await session.run("style.modify", { style: "Quote", settings: { font: { size: 40 } } });
	await session.run(RESET);
	expect(firstParagraph()).toMatchObject({ style: "Mine", runs: [{ size: 31 }] });
	expect(await saved("Quote")).not.toContain("w:sz ");
});

test("A list style keeps its list", async () => {
	await session.run("text.type", { text: "One" });
	await session.run("style.apply", { style: "List Bullet" });
	const { list } = firstParagraph();
	await session.run(APPLY, { set: "Memo" });
	expect(list).not.toBeNull();
	expect(firstParagraph().list).toEqual(list);
});

test("Default is the spacing of the set, also after the document is opened again", async () => {
	await session.run(APPLY, { set: "Broadsheet" });
	await session.run(SPACING, { preset: "double" });
	expect(firstParagraph().spacing).toMatchObject({ after: 8, line: { value: 2 } });
	const { bytes } = await session.save();
	await session.open([{ name: "again.docx", bytes }]);
	expect(styleSet()).toBe("Broadsheet");
	await session.run(SPACING, { preset: "default" });
	expect(firstParagraph().spacing).toMatchObject({ after: 8, line: { value: 1.2 } });
	await session.run(SPACING, { preset: "compact" });
	await session.run(APPLY, { set: "Memo" });
	expect(session.state().undo[0]).toBe("Style Sets");
});

test("Sets of the user's stay on this device until they are deleted, and documents keep their styles", async () => {
	const { openware } = createFakePlatform({ capabilities: ["session.state", "storage.scratch"] });
	const first = await createSession(openware);
	await first.run("style.modify", { style: "Heading 2", settings: { font: { size: 27 } } });
	await first.run(SPACING, { preset: "compact" });
	await first.run(SAVE, { name: " House " });
	const later = await createSession(openware);
	await later.run("file.new", { unsaved: "discard" });
	await later.run(APPLY, { set: "House" });
	await later.run("style.apply", { style: "Heading 2" });
	expect(styleSet(later)).toBe("House");
	expect(firstParagraph(later).mark.size).toBe(27);
	await later.run(DELETE, { name: "House" });
	expect(styleSet(later)).toBeNull();
	expect(firstParagraph(later).mark.size).toBe(27);
	await later.run(SPACING, { preset: "double" });
	await later.run(SPACING, { preset: "default" });
	await later.run("style.apply", { style: "Normal" });
	expect(firstParagraph(later).spacing).toMatchObject({ after: 4, line: { value: 1 } });
});

test("A damaged file of sets gives those that make sense", async () => {
	const { openware, scratch } = createFakePlatform({
		capabilities: ["session.state", "storage.scratch"],
	});
	const kept = [["Bare", "<w:styles/>"], ["Bad", "<w:sty"], ["Worse", 5], [7], null];
	scratch.set(PATH, new TextEncoder().encode(JSON.stringify(kept)).buffer);
	const damaged = await createSession(openware);
	await damaged.run(APPLY, { set: "Bare" });
	expect(styleSet(damaged)).toBe("Bare");
	for (const set of ["Bad", "Worse"]) {
		await expect(damaged.run(APPLY, { set })).rejects.toThrow(set);
	}
});

test("Bad settings are problems and change nothing", async () => {
	const problems: readonly (readonly [string, Record<string, unknown>, string])[] = [
		[APPLY, { set: "toString" }, "There is no style set named toString."],
		[SAVE, { name: "  " }, "Enter a name."],
		[SAVE, { name: "Ledger" }, "Ledger is a built-in style set."],
		[SAVE, { name: "x".repeat(101) }, "at most 100 characters"],
		[DELETE, { name: "Ledger" }, "There is no custom style set named Ledger."],
		[SPACING, { preset: "wide" }, "preset must be one of default"],
	];
	for (const [command, args, message] of problems) {
		await expect(session.run(command, args)).rejects.toThrow(message);
	}
	expect(session.state().undo).toEqual([]);
});

test("Neither Viewing nor a selected shape takes a style set", async () => {
	await session.run("shape.draw", { shape: "Rectangle", x: 100, y: 200 });
	expect(session.state().selection.objects).toHaveLength(1);
	expect(session.state().disabled).toEqual(expect.arrayContaining([APPLY, RESET, SPACING]));
	await session.run("select.none");
	await session.run("tracking.mode", { mode: "Viewing" });
	await session.run(APPLY, { set: "Memo" });
	expect(styleSet()).toBe("Openware");
});
