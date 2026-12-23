import { expect, test } from "vitest";
import type { HeadlessFile } from "../../../packages/tool-sdk/src/headless/index.ts";
import {
	fixture,
	makeDeck,
	newPresentation,
	openFile,
	openFixture,
	problemAfter,
	random,
	readPptx,
	type Slides,
	savePptx,
	slideNames,
	unzip,
	word,
} from "./support.ts";
import { compoundStreams, isCompoundFile } from "./support-files.ts";

/** deck.pptx's titles, which locked.pptx holds once it is decrypted. */
const DECK_TITLES = ["Quarterly review", "Agenda", "Numbers"];

/** Opens an encrypted file, which shows the Password dialog, and answers it with `password`, or cancels it when that is left out. */
async function openLocked(tool: Slides, file: HeadlessFile, password?: string): Promise<void> {
	await tool.open([file]).catch(() => undefined);
	await tool.run("file.open-password", password === undefined ? {} : { password });
}

/** custom.xml's property named `name`, as text. */
function customProperty(pptx: ReturnType<typeof readPptx>, name: string): string | undefined {
	const path = pptx.related("", "custom-properties") ?? "docProps/custom.xml";
	if (!pptx.has(path)) return undefined;
	const found = pptx
		.xml(path)
		.children.find((property) => property.name === "property" && property.attributes.name === name);
	return found?.children.map((value) => value.text.trim()).join("");
}

test("slides.protect.encrypt", async () => {
	const values = random("slides.protect.encrypt");
	const deck = makeDeck(values);
	const password = word(values, deck.titles).toLowerCase();
	const tool = await openFile(deck.file);
	await tool.run("file.encrypt", { password });
	const saved = await tool.save();
	expect(isCompoundFile(saved.bytes), "a compound file").toBe(true);
	expect(() => unzip(saved.bytes), "a zip package").toThrow();
	expect(compoundStreams(saved.bytes)).toEqual(
		expect.arrayContaining(["EncryptionInfo", "EncryptedPackage"]),
	);
	const other = await newPresentation();
	await openLocked(other, saved, password);
	expect(slideNames(other)).toEqual(deck.titles);
});

test("slides.protect.open", async () => {
	const tool = await newPresentation();
	await openLocked(tool, fixture("locked.pptx"), "openware");
	expect(slideNames(tool)).toEqual(DECK_TITLES);
	expect(tool.state().current).toBe(1);
});

test("slides.protect.wrong", async () => {
	const values = random("slides.protect.wrong");
	const wrong = word(values, ["openware"]).toLowerCase();
	const tool = await openFixture("blank.pptx");
	const locked = fixture("locked.pptx");
	await tool.open([locked]).catch(() => undefined);
	const problem = await problemAfter(tool, () =>
		tool.run("file.open-password", { password: wrong }),
	);
	expect(problem).toContain("password is incorrect");
	expect(tool.state().presentation.name).toBe("blank.pptx");
	expect(tool.state().slides).toHaveLength(1);
	await openLocked(tool, locked).catch(() => undefined);
	expect(tool.state().presentation.name).toBe("blank.pptx");
	expect(tool.state().slides).toHaveLength(1);
});

test("slides.protect.remove", async () => {
	const tool = await newPresentation();
	await openLocked(tool, fixture("locked.pptx"), "openware");
	await tool.run("file.encrypt", { password: "" });
	const saved = await tool.save();
	expect(readPptx(saved).slides).toHaveLength(3);
	const other = await openFile(saved);
	expect(other.state().problem).toBeNull();
	expect(slideNames(other)).toEqual(DECK_TITLES);
});

test("slides.protect.final", async () => {
	const deck = makeDeck(random("slides.protect.final"));
	const tool = await openFile(deck.file);
	await tool.run("file.mark-as-final", { on: true });
	expect(tool.state().disabled).toEqual(expect.arrayContaining(["slide.new", "slide.delete"]));
	await tool.run("slide.new").catch(() => undefined);
	expect(tool.state().slides).toHaveLength(3);
	const pptx = await savePptx(tool);
	expect(customProperty(pptx, "_MarkAsFinal")).toMatch(/^(true|1)$/);
});

test("slides.protect.edit-anyway", async () => {
	const deck = makeDeck(random("slides.protect.edit-anyway"));
	const marking = await openFile(deck.file);
	await marking.run("file.mark-as-final", { on: true });
	const copy = await marking.save();
	const tool = await openFile(copy);
	expect(tool.state().presentation.markedAsFinal, "the Marked as Final bar").toBe(true);
	expect(tool.state().disabled).toContain("slide.new");
	// Edit Anyway clears the mark.
	await tool.run("file.mark-as-final", { on: false });
	expect(tool.state().presentation.markedAsFinal, "the Marked as Final bar").toBe(false);
	await tool.run("slide.new");
	expect(tool.state().slides).toHaveLength(4);
});
