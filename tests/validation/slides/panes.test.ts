import { expect, test } from "vitest";
import { openFixture, random } from "./support.ts";

test("slides.panes.thumbnails", async () => {
	const values = random("slides.panes.thumbnails");
	const position = values.int(1, 3);
	const tool = await openFixture("deck.pptx");
	await tool.run("slide.select", { slide: position });
	const editor = tool.state().paneSizes.editor;
	await tool.run("view.thumbnails");
	expect(tool.state().shown).not.toContain("thumbnails");
	expect(tool.state().paneSizes.editor).toBeGreaterThan(editor);
	await tool.run("view.thumbnails");
	expect(tool.state().shown).toContain("thumbnails");
	expect(tool.state().selection.slides).toEqual([position]);
});

test("slides.panes.focus", async () => {
	const tool = await openFixture("deck.pptx");
	expect(tool.state().shown).toContain("notes");
	// The given: the focus in the slide editor, wherever the tool puts it when the file opens.
	for (let step = 0; step < 10 && tool.state().focus !== "slide-editor"; step++) {
		await tool.run("view.next-pane");
	}
	expect(tool.state().focus).toBe("slide-editor");
	const visited: string[] = [];
	for (let step = 0; step < 6; step++) {
		await tool.run("view.next-pane");
		visited.push(tool.state().focus);
	}
	expect(visited).toEqual([
		"notes",
		"status-bar",
		"menu-bar",
		"toolbar-row",
		"thumbnails",
		"slide-editor",
	]);
	await tool.run("view.previous-pane");
	expect(tool.state().focus).toBe("thumbnails");
});

test("slides.panes.sizes", async () => {
	const values = random("slides.panes.sizes");
	const tool = await openFixture("deck.pptx");
	const opened = tool.state().paneSizes;
	const drawn = values.int(120, 320);
	const size = drawn === opened.notes ? drawn + 7 : drawn;
	await tool.run("view.pane-size", { pane: "notes", size });
	expect(tool.state().paneSizes.notes).toBe(size);
	await tool.run("view.reset-panes");
	expect(tool.state().paneSizes.notes).toBe(opened.notes);
	expect(tool.state().paneSizes.thumbnails).toBe(opened.thumbnails);
});
