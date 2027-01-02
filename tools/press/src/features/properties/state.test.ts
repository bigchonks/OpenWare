// @vitest-environment node
// jsdom has a TextEncoder of another realm, whose bytes are no Uint8Array of the tests.

import { createFakePlatform } from "@openware/tool-sdk/testing";
import { strFromU8, strToU8, unzipSync, zipSync } from "fflate";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { createSession } from "../../headless.ts";
import { documentStatistics } from "../../model/statistics.ts";

const CORE = "docProps/core.xml";
const APP = "docProps/app.xml";
const NOON = new Date("2026-03-04T12:00:00Z");

let session: Awaited<ReturnType<typeof createSession>>;

beforeEach(async () => {
	vi.useFakeTimers({ toFake: ["Date"], now: NOON });
	session = await createSession();
	await session.run("text.type", { text: "One two\n\nThree" });
});

afterEach(() => {
	vi.useRealTimers();
});

const set = (args: Record<string, unknown>) => session.run("file.properties", args);
const shown = () => session.run("dialog.settings", { command: "file.properties" });
const wait = (minutes: number) => vi.setSystemTime(Date.now() + minutes * 60_000);

async function savedFiles() {
	const { bytes } = await session.save({ name: "plan", format: "docx" });
	return unzipSync(bytes);
}

async function saved(path: string): Promise<string> {
	return strFromU8((await savedFiles())[path] ?? new Uint8Array());
}

/** Saves the document and opens it with some of its parts as given. */
async function reopen(parts: Record<string, string>, name = "plan.docx"): Promise<void> {
	const given = Object.entries(parts).map(([path, xml]) => [path, strToU8(xml)]);
	const bytes = zipSync({ ...(await savedFiles()), ...Object.fromEntries(given) });
	await session.open([{ name, bytes }]);
}

test("Several properties are one step of Undo, and the same ones again are none", async () => {
	await set({ title: "Plan", company: "Harbour & Co", comments: "One\nTwo" });
	expect(session.state().undo).toEqual(["Properties", "Typing"]);
	expect(session.state().document.unsaved).toBe(true);
	await set({ title: " Plan ", company: "Harbour & Co" });
	expect(session.state().undo).toHaveLength(2);
	expect(await shown()).toMatchObject({ title: "Plan", comments: "One\nTwo", manager: "" });
	await session.run("edit.undo");
	expect(await shown()).toMatchObject({ title: "", company: "", comments: "" });
});

test("A property that is emptied is taken out of the file", async () => {
	await set({ subject: "Boats", manager: "Ana" });
	await set({ subject: "", manager: "" });
	expect(await saved(CORE)).not.toContain("dc:subject");
	expect(await saved(APP)).not.toContain("Manager");
});

test("What else the file tells is kept, whatever prefixes it uses", async () => {
	const names = "http://schemas.openxmlformats.org";
	await reopen({
		[CORE]: `<coreProperties xmlns="${names}/package/2006/metadata/core-properties" xmlns:d="http://purl.org/dc/elements/1.1/"><d:title>Old</d:title><d:language>en</d:language><version>3</version></coreProperties>`,
		[APP]: `<a:Properties xmlns:a="${names}/officeDocument/2006/extended-properties"><a:Application>Other</a:Application><a:Company>Old</a:Company></a:Properties>`,
	});
	expect(await shown()).toMatchObject({ title: "Old", company: "Old" });
	await set({ title: "New", tags: "a; b", company: "Harbour", manager: "Ana" });
	const core = await saved(CORE);
	expect(core).toContain("<d:title>New</d:title><d:language>en</d:language><version>3</version>");
	expect(core).toContain("<cp:keywords>a; b</cp:keywords>");
	expect(core).toContain("xmlns:cp=");
	const app = await saved(APP);
	expect(app).toContain("<a:Application>Other</a:Application><a:Company>Harbour</a:Company>");
	expect(app).toContain("<Manager>Ana</Manager>");
	expect(app).toContain(` xmlns="${names}/officeDocument/2006/extended-properties"`);
});

test("Damaged properties read as none, and the document is saved with new ones", async () => {
	await reopen({ [CORE]: "<cp:coreProperties>", [APP]: "no XML" });
	expect(await shown()).toMatchObject({ title: "", company: "" });
	await set({ title: "Plan", company: "Harbour" });
	await reopen({});
	expect(await shown()).toMatchObject({ title: "Plan", company: "Harbour" });
	const relationships = await saved("_rels/.rels");
	expect(relationships.match(/extended-properties" Target/g)).toHaveLength(1);
});

test("Only text is taken, without the characters that no file can hold", async () => {
	await expect(set({ title: 3 })).rejects.toThrow("title");
	await expect(set({ title: "Plan", tags: null })).rejects.toThrow("tags");
	expect(session.state().undo).toEqual(["Typing"]);
	await set({ title: "A\u0000B\fC" });
	expect(await shown()).toMatchObject({ title: "AB C" });
});

test("Nothing is set while the document is only viewed, and its statistics still read", async () => {
	await session.run("tracking.mode", { mode: "Viewing" });
	expect(session.state().disabled).toContain("file.properties");
	expect(session.state().disabled).not.toContain("file.statistics");
	await set({ title: "Plan" });
	expect(await shown()).toMatchObject({ title: "" });
});

test("A document never saved has no dates, and a saved one tells when and by whom", async () => {
	const unsaved = { created: null, modified: null, lastModifiedBy: null, size: null };
	expect(documentStatistics()).toEqual({
		...{ pages: 1, words: 3, characters: 11, charactersWithSpaces: 12, paragraphs: 2, lines: 2 },
		...{ editingMinutes: 0, ...unsaved },
	});
	wait(5);
	const { bytes } = await session.save({ name: "plan", format: "docx" });
	const told = {
		...{ created: "2026-03-04T12:00:00Z", modified: "2026-03-04T12:05:00Z" },
		...{ lastModifiedBy: "Guest", size: bytes.length, editingMinutes: 5 },
	};
	expect(documentStatistics()).toMatchObject(told);
	await session.run("edit.undo");
	expect(documentStatistics()).toMatchObject({ ...told, words: 0 });
});

test("The editing time goes on from what the file tells", async () => {
	wait(5);
	await reopen({});
	expect(documentStatistics().editingMinutes).toBe(5);
	wait(2.5);
	expect(documentStatistics().editingMinutes).toBe(7);
	expect(await saved(APP)).toContain("<TotalTime>7</TotalTime>");
	expect(await saved(APP)).toContain("<TotalTime>7</TotalTime>");
});

test("A document from a template is one of the user's, made now", async () => {
	await set({ title: "Letter", author: "Sam" });
	wait(5);
	const { bytes } = await session.save({ name: "letter", format: "dotx" });
	wait(5);
	await session.run("file.new-from-template", { files: [{ name: "letter.dotx", bytes }] });
	expect(await shown()).toMatchObject({ title: "Letter", author: "Guest" });
	expect(documentStatistics()).toMatchObject({ editingMinutes: 0, size: null, created: null });
	expect(await saved(CORE)).toContain(">2026-03-04T12:10:00Z</dcterms:created>");
});

test("A text file tells its size and no dates", async () => {
	const bytes = strToU8("Four words are here");
	await session.open([{ name: "notes.txt", bytes }]);
	expect(documentStatistics()).toMatchObject({ words: 4, size: 19, created: null, modified: null });
});

test("The size of the file stays known when the session is opened again", async () => {
	const platform = createFakePlatform({ capabilities: ["session.state", "storage.scratch"] });
	session = await createSession(platform.openware);
	await session.run("text.type", { text: "One" });
	const { bytes } = await session.save({ name: "plan", format: "docx" });
	session = await createSession(platform.openware);
	expect(documentStatistics()).toMatchObject({ size: bytes.length, words: 1 });
});
