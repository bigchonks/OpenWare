// @vitest-environment node
import { beforeEach, describe, expect, it } from "vitest";
import { createSession } from "../../headless.ts";
import { notesSelection, selectInNotes } from "../../model/document.ts";

let tool: ReturnType<typeof createSession>;

/** Two slides with the word plan in their titles, the notes of the first and a table on the second. */
beforeEach(async () => {
	tool = createSession();
	await tool.run("file.new");
	await tool.run("text.edit", { object: "Title 1" });
	await tool.run("text.type", { text: "Plan plan" });
	await tool.run("slide.notes", { text: "The plan" });
	await tool.run("slide.new", { layout: "Title Only" });
	await tool.run("table.insert");
	await tool.run("text.select", { object: "Table 2", start: 0, end: 0, cell: [2, 3] });
	await tool.run("text.type", { text: "planned" });
	await tool.run("slide.select", { slide: 1 });
});

const titleText = () =>
	tool
		.state()
		.slides[0]?.objects[0]?.text?.paragraphs.flatMap(({ runs }) => runs.map((run) => run.text))
		.join("");

describe("edit.find", () => {
	const find = (findWhat = "plan") => tool.run("edit.find", { findWhat });

	it("goes through objects, notes and cells, and round", async () => {
		const title = { slide: 1, object: "Title 1", start: 0, end: 4 };
		expect(await find()).toEqual(title);
		expect(await find()).toEqual({ ...title, start: 5, end: 9 });
		expect(await find()).toEqual({ slide: 1, object: "notes", start: 4, end: 8 });
		expect(notesSelection()).toEqual({ start: 4, end: 8 });
		expect(await find()).toEqual({ slide: 2, object: "Table 2", start: 0, end: 4 });
		expect(tool.state().selection.cell).toEqual({ row: 2, column: 3 });
		expect(await find()).toEqual(title);
	});

	it("shows what it finds: the slide editor or the notes", async () => {
		await tool.run("view.notes", { on: false });
		await tool.run("edit.find", { findWhat: "The" });
		expect(tool.state().shown).toContain("notes");
		await tool.run("view.notes-page");
		await tool.run("edit.find", { findWhat: "planned" });
		expect(tool.state().view).toBe("normal");
	});

	it("keeps the selection when there is no match, and waits in Slide Sorter", async () => {
		await tool.run("text.select", { object: "Title 1", start: 1, end: 3 });
		await expect(find("nowhere")).rejects.toThrow("wasn't found");
		await expect(find("")).rejects.toThrow("wasn't found");
		expect(tool.state().selection.text).toEqual({ start: 1, end: 3 });
		await tool.run("view.slide-sorter");
		expect(tool.state().disabled).toContain("edit.find");
	});
});

describe("edit.replace", () => {
	const replace = (replaceWith: string) =>
		tool.run("edit.replace", { findWhat: "plan", replaceWith });

	it("only finds while no match is selected, then replaces one at a time", async () => {
		await replace("goal");
		expect(titleText()).toBe("Plan plan");
		await replace("a plan");
		expect(titleText()).toBe("a plan plan");
		expect(tool.state().selection.text).toEqual({ start: 7, end: 11 });
		await replace("");
		expect(titleText()).toBe("a plan ");
		expect(tool.state().history.undo[0]).toBe("Replace");
		expect(notesSelection()).toEqual({ start: 4, end: 8 });
		await replace("goal");
		expect(tool.state().slides[0]?.notes).toBe("The goal");
	});

	it("leaves the text cursor after the last match", async () => {
		await tool.run("edit.find", { findWhat: "The" });
		await tool.run("edit.replace", { findWhat: "The", replaceWith: "A" });
		expect(notesSelection()).toEqual({ start: 1, end: 1 });
	});
});

describe("edit.replace-all", () => {
	const args = { findWhat: "plan", replaceWith: "x" };

	it("replaces on every slide as one step, with the text cursor inside its text", async () => {
		await tool.run("text.select", { object: "Title 1", start: 9, end: 9 });
		expect(await tool.run("edit.replace-all", args)).toBe(4);
		expect(titleText()).toBe("x x");
		expect(tool.state().selection.text).toEqual({ start: 3, end: 3 });
		expect(tool.state().slides[0]?.notes).toBe("The x");
		await tool.run("edit.undo");
		expect(titleText()).toBe("Plan plan");
		expect(tool.state().slides[0]?.notes).toBe("The plan");
	});

	it("keeps the cursor inside the notes", async () => {
		selectInNotes({ start: 8, end: 8 });
		await tool.run("edit.replace-all", args);
		expect(notesSelection()).toEqual({ start: 5, end: 5 });
	});

	it("fits a text box on another slide to its new text", async () => {
		await tool.run("slide.select", { slide: 2 });
		await tool.run("shape.draw", { shape: "Text Box", x: 50, y: 300 });
		await tool.run("text.type", { text: "one" });
		const box = () => tool.state().slides[1]?.objects.at(-1);
		const before = box()?.width ?? 0;
		await tool.run("slide.select", { slide: 1 });
		await tool.run("edit.replace-all", { findWhat: "one", replaceWith: "one and many more" });
		expect(box()?.width).toBeGreaterThan(before);
	});
});

it("opens its dialogs with the selected words", async () => {
	await tool.run("text.select", { object: "Title 1", start: 0, end: 4 });
	const settings = await tool.run("dialog.settings", { command: "edit.replace" });
	const usual = { matchCase: false, wholeWords: false };
	expect(settings).toEqual({ findWhat: "Plan", replaceWith: "", ...usual });
	const bad = { command: "edit.find", settings: { findWhat: 7 } };
	await expect(tool.run("dialog.settings", bad)).rejects.toThrow("findWhat");
});
