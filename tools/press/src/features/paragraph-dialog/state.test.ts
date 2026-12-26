// @vitest-environment node
// jsdom has a TextEncoder of another realm, whose bytes are no Uint8Array of the tests.

import { createFakePlatform } from "@openware/tool-sdk/testing";
import { beforeEach, expect, test } from "vitest";
import { createSession } from "../../headless.ts";
import { currentLayout } from "../../model/state.ts";

type Session = Awaited<ReturnType<typeof createSession>>;
type Settings = Readonly<Record<string, unknown>>;

let session: Session;

beforeEach(async () => {
	session = await createSession();
	await session.run("text.type", { text: "One\nTwo\nThree" });
});

function paragraphs(of = session) {
	return of.state().body.flatMap((block) => (block.kind === "paragraph" ? [block] : []));
}

async function shown(settings: Settings = {}, of = session): Promise<Settings> {
	const read = await of.run("dialog.settings", { command: "format.paragraph", settings });
	return { ...(read as Settings) };
}

test("The dialog opens blank where the selected paragraphs differ", async () => {
	await session.run("format.paragraph", { left: 36, special: "Hanging", keepWithNext: true });
	await session.run("select.all");
	expect(await shown()).toMatchObject({
		...{ alignment: "Left", left: null, special: null, by: null, keepWithNext: null },
	});
	await session.run("format.paragraph", { before: 6 });
	expect(paragraphs().map(({ spacing }) => spacing.before)).toEqual([6, 6, 6]);
	expect(paragraphs().map(({ indent }) => indent.left)).toEqual([0, 0, 36]);
});

test("A setting brings along what it needs", async () => {
	expect(await shown({ special: "First line" })).toMatchObject({ by: 36 });
	expect(await shown({ by: 20 })).toMatchObject({ special: "First line", by: 20 });
	expect(await shown({ lineSpacing: "Double" })).toMatchObject({ at: null });
	expect(await shown({ lineSpacing: "Exactly" })).toMatchObject({ at: 12 });
	await session.run("format.paragraph", { lineSpacing: "Single" });
	expect(await shown({ at: 3 })).toMatchObject({ lineSpacing: "Multiple", at: 3 });
});

test("What a paragraph already has changes nothing", async () => {
	const before = session.state().undo;
	await session.run("format.paragraph", { alignment: "Left", at: 1.16, widowControl: true });
	expect(session.state().undo).toEqual(before);
});

test("A heading style keeps its outline level, and only a heading is collapsed", async () => {
	await session.run("format.paragraph", { collapsed: true });
	expect(await shown()).toMatchObject({ collapsed: false });
	await session.run("style.heading", { level: 2 });
	await session.run("format.paragraph", { outlineLevel: "Level 5", collapsed: true });
	expect(paragraphs()[2]?.outlineLevel).toBe(2);
	expect(await shown()).toMatchObject({ outlineLevel: "Level 2", collapsed: true });
	const saved = await session.save();
	const again = await createSession();
	await again.open([saved]);
	await again.run("text.place", { paragraph: 3, offset: 0 });
	expect(await shown({}, again)).toMatchObject({ collapsed: true });
});

test("A problem names its field, which mirrored indents call by another name", async () => {
	const run = (args: Settings) => session.run("format.paragraph", args);
	await expect(run({ left: 2000 })).rejects.toThrow("Left must be between -1584 and 1584 pt.");
	await expect(run({ left: 2000, mirrorIndents: true })).rejects.toThrow("Inside must be");
	await expect(run({ lineSpacing: "Exactly", at: 0 })).rejects.toThrow(
		"At must be between 0.7 and 1584 pt.",
	);
	await expect(run({ before: null })).rejects.toThrow("Before must be between 0 and 1584 pt.");
});

test("Reset takes a paragraph out of its list and keeps its style", async () => {
	await session.run("style.heading", { level: 1 });
	await session.run("format.paragraph", { alignment: "Right", pageBreakBefore: true });
	await session.run("paragraph.numbering");
	await session.run("paragraph.reset");
	expect(paragraphs()[2]).toMatchObject({ style: "Heading 1", align: "left", list: null });
	expect(session.state().pages).toHaveLength(1);
});

test("The default goes into Normal, and what a paragraph sets itself stays", async () => {
	await session.run("format.paragraph", { after: 3 });
	const settings = { after: 20, lineSpacing: "Double" };
	await session.run("format.paragraph-default", { settings, scope: "document" });
	expect(paragraphs().map(({ spacing }) => spacing.after)).toEqual([20, 20, 3]);
	expect(paragraphs()[0]?.spacing.line).toEqual({ rule: "multiple", value: 2 });
	await session.run("file.new", { unsaved: "discard" });
	expect(paragraphs()[0]?.spacing.after).toBe(8);
});

test("The default of new documents stays on the device", async () => {
	const own = createFakePlatform();
	const first = await createSession(own.openware);
	const settings = { after: 20, alignment: "Justified" };
	await first.run("format.paragraph-default", { settings, scope: "new-documents" });
	const elsewhere = await createSession(createFakePlatform().openware);
	expect(paragraphs(elsewhere)[0]).toMatchObject({ align: "left", spacing: { after: 8 } });
	const later = createFakePlatform();
	for (const [path, data] of own.scratch) later.scratch.set(path, data);
	const again = await createSession(later.openware);
	expect(paragraphs(again)[0]?.spacing.after).toBe(20);
	await again.run("file.new", { unsaved: "discard" });
	expect(paragraphs(again)[0]).toMatchObject({ align: "justified", spacing: { after: 20 } });
});

test("Mirrored indents trade sides on even pages", async () => {
	await session.run("select.all");
	await session.run("format.paragraph", {
		...{ left: 100, right: 20, mirrorIndents: true, pageBreakBefore: true },
	});
	const { pages } = session.state();
	expect(pages).toHaveLength(3);
	const lefts = currentLayout().pages.map(({ body }) => body.lines[0]?.box.line.left);
	expect(lefts).toEqual([100, 20, 100]);
});
