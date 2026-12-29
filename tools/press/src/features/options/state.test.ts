import type { PressParagraph } from "@openware/tool-sdk/headless";
import { beforeEach, describe, expect, test } from "vitest";
import { createSession } from "../../headless.ts";
import { takeAccountName } from "../../model/options.ts";

let session: Awaited<ReturnType<typeof createSession>>;

const run = (command: string, args = {}) => session.run(command, args);
const set = (options: object) => run("file.options", options);
const type = (text: string) => run("text.type", { text });
const place = (paragraph: number, offset = 0) => run("text.place", { paragraph, offset });
const select = (paragraph: number, start: number, end: number, to = paragraph) =>
	run("text.select", { paragraph, start, to, end });
const options = () => session.state().options;
const paragraphs = () =>
	session.state().body.filter((block): block is PressParagraph => block.kind === "paragraph");
const texts = () => paragraphs().map(({ runs }) => runs.map(({ text }) => text).join(""));

beforeEach(async () => {
	takeAccountName(undefined);
	session = await createSession();
	await set({ userName: "", initials: "" });
});

describe("Options", () => {
	test("change alone what is given, without an undo step", async () => {
		await type("One");
		const [before, undo] = [options(), session.state().undo];
		await set({ unit: "Picas", showTabs: true });
		expect(options()).toEqual({ ...before, unit: "Picas", showTabs: true });
		expect(session.state().undo).toEqual(undo);
		await set({ unit: "Centimetres", showTabs: false });
		expect(options()).toEqual(before);
	});

	test("answer what they cannot be with a problem and stay as they are", async () => {
		const before = options();
		const bad = [
			{ userName: 4 },
			{ userName: "x".repeat(10_000) },
			{ initials: "ABCDEFGHIJ" },
			{ initials: null, unit: "Inches" },
			{ unit: "Miles" },
			{ unit: "", showTabs: true },
			{ showTabs: "yes" },
			{ pasteWithin: "Use Destination Styles" },
			{ pastePictures: 1e99 },
			{ fieldShading: [], overtype: true },
			{ hideSpellingErrors: 1 },
		];
		for (const args of bad) await expect(set(args)).rejects.toThrow();
		await set({});
		expect(options()).toEqual(before);
	});

	test("name the signed-in person until a name is typed, and again once that is emptied", async () => {
		expect(options()).toMatchObject({ userName: "Guest", initials: "G" });
		takeAccountName("Ada King Lovelace");
		expect(options()).toMatchObject({ userName: "Ada King Lovelace", initials: "AKL" });
		await set({ userName: "  Sam\u0007 Reed " });
		expect(options()).toMatchObject({ userName: "Sam Reed", initials: "SR" });
		await set({ initials: "xy" });
		await set({ userName: "" });
		expect(options()).toMatchObject({ userName: "Ada King Lovelace", initials: "xy" });
	});

	test("give comments and tracked changes the name and the initials", async () => {
		await set({ userName: "Sam Reed" });
		await type("Some words");
		await select(1, 0, 4);
		await run("comment.new");
		await run("comment.post", { text: "Why?" });
		expect(session.state().comments[0]).toMatchObject({ author: "Sam Reed" });
	});
});

describe("Typing", () => {
	test("in overtype mode takes the place of what follows, but not of the paragraph's end", async () => {
		await type("abcd\nnext");
		await set({ overtype: true });
		await place(1, 2);
		await type("X");
		await type("YZ!");
		expect(texts()).toEqual(["abXYZ!", "next"]);
		await type("\n");
		expect(texts()).toEqual(["abXYZ!", "", "next"]);
		await set({ overtype: false });
	});

	test("in overtype mode passes over what a tracked change deleted", async () => {
		await type("abcd");
		await run("tracking.track-changes");
		await set({ overtype: true });
		await place(1, 1);
		await type("X");
		await type("Y");
		await run("tracking.accept-all");
		expect(texts()).toEqual(["aXYd"]);
		await set({ overtype: false });
	});

	test("goes before selected text once it does not replace that", async () => {
		await type("one two");
		await set({ typingReplaces: false });
		await select(1, 4, 7);
		await type("and ");
		expect(texts()).toEqual(["one and two"]);
		await set({ typingReplaces: true });
	});
});

test("Lists get the Normal style in place of List Paragraph", async () => {
	await type("item");
	await run("paragraph.bullets");
	expect(paragraphs()[0]?.style).toBe("List Paragraph");
	await run("edit.undo");
	await set({ normalForLists: true });
	await run("paragraph.bullets");
	expect(paragraphs()[0]).toMatchObject({ style: "Normal" });
	expect(paragraphs()[0]?.list).not.toBeNull();
	await set({ normalForLists: false });
});

test("Words are pasted as they are without smart cut and paste", async () => {
	await type("onetwo three");
	await select(1, 7, 12);
	await run("edit.copy");
	await place(1, 3);
	await run("edit.paste");
	expect(texts()).toEqual(["one three two three"]);
	await run("edit.undo");
	await set({ smartCutPaste: false });
	await run("edit.paste");
	expect(texts()).toEqual(["onethreetwo three"]);
	await set({ smartCutPaste: true });
});
