import type { PressParagraph } from "@openware/tool-sdk/headless";
import { beforeEach, describe, expect, test } from "vitest";
import { createSession } from "../headless.ts";

let session: Awaited<ReturnType<typeof createSession>>;

const run = (command: string, args = {}) => session.run(command, args);
const place = (paragraph: number, offset = 0) => run("text.place", { paragraph, offset });
const select = (paragraph: number, start: number, end: number, to = paragraph) =>
	run("text.select", { paragraph, start, to, end });
const paragraphs = () =>
	session.state().body.filter((block): block is PressParagraph => block.kind === "paragraph");
const texts = () => paragraphs().map(({ runs }) => runs.map(({ text }) => text).join(""));
const runsOf = (number: number) => paragraphs()[number - 1]?.runs ?? [];

/** Types into a new document after another one was copied from. */
async function startOther(text: string): Promise<void> {
	await run("file.new", { unsaved: "discard" });
	await run("text.type", { text });
}

beforeEach(async () => {
	session = await createSession();
});

describe("Merge Formatting", () => {
	beforeEach(async () => {
		await run("file.options", { pasteWithin: "Merge Formatting" });
		await run("text.type", { text: "one two three\nplace" });
		await select(1, 0, 13);
		await run("text.font-size", { size: 30 });
		await run("text.italic");
		await select(1, 4, 7);
		await run("text.bold");
	});

	test("takes the formatting at the cursor and keeps the emphasis of a part", async () => {
		await select(1, 0, 13);
		await run("edit.copy");
		await place(2, 5);
		await run("edit.paste");
		expect(texts()).toEqual(["one two three", "place one two three"]);
		const { size } = runsOf(2)[0] ?? {};
		expect(runsOf(2).map((each) => each.size)).toEqual(runsOf(2).map(() => size));
		expect(size).not.toBe(30);
		expect(runsOf(2).filter(({ bold }) => bold)).toMatchObject([{ text: "two" }]);
		expect(runsOf(2).filter(({ italic }) => italic)).toEqual([]);
	});

	test("keeps headings and lists, and gives other paragraphs the formatting around", async () => {
		await run("file.new", { unsaved: "discard" });
		await run("text.type", { text: "Head\nBody\nItem\nplace" });
		await place(1);
		await run("style.apply", { style: "Heading 1" });
		await place(2);
		await run("paragraph.align-right");
		await place(3);
		await run("paragraph.bullets");
		await place(4);
		await run("paragraph.align-centre");
		await select(1, 0, 0, 4);
		await run("edit.copy");
		await place(4, 0);
		await run("edit.paste");
		const pasted = paragraphs().slice(3, 6);
		expect(pasted.map(({ style }) => style)[0]).toBe("Heading 1");
		expect(pasted[1]?.align).toBe("centre");
		expect(pasted[2]?.list).not.toBeNull();
	});
});

describe("Keep Text Only", () => {
	beforeEach(async () => {
		await run("file.options", { pasteWithin: "Keep Text Only" });
		await run("text.type", { text: "one\ntwo\nplace" });
		await select(1, 0, 3, 2);
		await run("paragraph.numbering");
		await run("text.bold");
	});

	test("leaves the formatting and keeps the numbers of whole items", async () => {
		await select(1, 0, 0, 3);
		await run("edit.copy");
		await place(3);
		await run("edit.paste");
		expect(texts()).toEqual(["one", "two", "1.\tone", "2.\ttwo", "place"]);
		expect(paragraphs()[2]?.list).toBeNull();
		expect(runsOf(3).some(({ bold }) => bold)).toBe(false);
	});

	test("leaves the numbers too once the option is off, and for a part of an item", async () => {
		await select(2, 0, 2);
		await run("edit.copy");
		await place(3);
		await run("edit.paste");
		expect(texts()[2]).toBe("twplace");
		await run("file.options", { pasteKeepLists: false });
		await select(1, 0, 0, 3);
		await run("edit.copy");
		await place(3);
		await run("edit.paste");
		expect(texts()).toEqual(["one", "two", "one", "two", "twplace"]);
	});
});

describe("Between documents", () => {
	const RED = "#FF0000";

	beforeEach(async () => {
		await run("text.type", { text: "Look here\n" });
		await place(1);
		await run("style.apply", { style: "Heading 1" });
		await run("style.modify", {
			style: "Heading 1",
			settings: { font: { size: 40, colour: RED } },
		});
		await select(1, 0, 9);
		await run("edit.copy");
	});

	/** Copies the heading with its mark. */
	async function copyWhole(): Promise<void> {
		await select(1, 0, 0, 2);
		await run("edit.copy");
	}

	const heading = () => paragraphs().find(({ style }) => style === "Heading 1");

	test("styles that conflict look as they do here, unless the option keeps their look", async () => {
		await copyWhole();
		await startOther("");
		await run("edit.paste");
		expect(heading()?.runs[0]?.size).not.toBe(40);
		await run("edit.undo");
		await run("file.options", { pasteConflict: "Keep Source Formatting" });
		await run("edit.paste");
		expect(heading()?.runs[0]).toMatchObject({ size: 40, colour: { hex: RED } });
	});

	test("the option for conflicts leaves copies whose styles look the same alone", async () => {
		await run("edit.undo");
		await copyWhole();
		await run("file.options", { pasteConflict: "Keep Text Only" });
		await startOther("");
		await run("edit.paste");
		expect(heading()).toBeDefined();
		await run("edit.undo");
		await run("file.options", { pasteBetween: "Keep Text Only" });
		await run("edit.paste");
		expect(heading()).toBeUndefined();
	});

	test("a theme with other fonts is a conflict, and the source's fonts can be kept", async () => {
		await run("edit.undo");
		await copyWhole();
		const { font } = heading()?.runs[0] ?? {};
		await startOther("");
		await run("design.theme", { theme: "Atlas" });
		await run("file.options", { pasteConflict: "Keep Source Formatting" });
		await run("edit.paste");
		expect(heading()?.runs[0]?.font).toBe(font);
	});

	test("text keeps its source's look inside a paragraph of another style", async () => {
		await run("file.options", { pasteConflict: "Keep Source Formatting" });
		await startOther("Before ");
		await run("edit.paste");
		expect(texts()).toEqual(["Before Look here"]);
		expect(paragraphs()[0]?.style).toBe("Normal");
		expect(runsOf(1).at(-1)).toMatchObject({ size: 40, colour: { hex: RED } });
	});
});

test("Objects are pasted whichever option is set", async () => {
	const bytes = new TextEncoder().encode('<svg width="20" height="10"/>');
	await run("file.options", { pasteWithin: "Keep Text Only" });
	await run("insert.pictures", { files: [{ name: "logo.svg", bytes: new Uint8Array(bytes) }] });
	await run("edit.copy");
	await place(1, 1);
	await run("edit.paste");
	expect(session.state().objects).toHaveLength(2);
});
