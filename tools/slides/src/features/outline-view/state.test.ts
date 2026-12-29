// @vitest-environment node
import { beforeEach, describe, expect, it } from "vitest";
import { createSession } from "../../headless.ts";

let tool: ReturnType<typeof createSession>;

/** The Outline as a line for each title, and a deeper one for each line of body text. */
function outline(): string[] {
	return tool
		.state()
		.outline.flatMap(({ title, body }) => [
			title,
			...body.map(({ text, level }) => `${"-".repeat(level)}${text}`),
		]);
}

const isDisabled = (command: string) => tool.state().disabled.includes(command);

async function edit(slide: number, object: string, at: number | "end" = "end"): Promise<void> {
	await tool.run("slide.select", { slide });
	await tool.run("text.edit", { object, at });
}

/** Three slides in Outline View: a title slide A with a, then B with b1, b2 below b1, and b3, then C with nothing below it. */
beforeEach(async () => {
	tool = createSession();
	await tool.run("file.new");
	await tool.run("text.edit", { object: "Title 1" });
	await tool.run("text.type", { text: "A" });
	await tool.run("text.edit", { object: "Subtitle 2" });
	await tool.run("text.type", { text: "a" });
	await tool.run("slide.new");
	await tool.run("text.edit", { object: "Title 1" });
	await tool.run("text.type", { text: "B" });
	await tool.run("text.edit", { object: "Content Placeholder 2" });
	await tool.run("text.type", { text: "b1\nb2\nb3" });
	await tool.run("text.select", { object: "Content Placeholder 2", start: 3, end: 5 });
	await tool.run("paragraph.increase-level");
	await tool.run("slide.new", { layout: "Title Only" });
	await tool.run("text.edit", { object: "Title 1" });
	await tool.run("text.type", { text: "C" });
	await tool.run("view.outline");
});

describe("Promote and Demote", () => {
	it("raises a line below level 1, and makes slides of those at level 1", async () => {
		await edit(2, "Content Placeholder 2", 4);
		await tool.run("paragraph.outline-promote");
		expect(outline()).toEqual(["A", "-a", "B", "-b1", "-b2", "-b3", "C"]);
		await tool.run("edit.undo");
		await tool.run("text.select", { object: "Content Placeholder 2", start: 0, end: 7 });
		await tool.run("paragraph.outline-promote");
		expect(outline()).toEqual(["A", "-a", "B", "b1", "-b2", "b3", "C"]);
		expect(tool.state().current).toBe(3);
		await tool.run("edit.undo");
		expect(outline()).toEqual(["A", "-a", "B", "-b1", "--b2", "-b3", "C"]);
	});

	it("makes a slide with the layout after a Title Slide of a subtitle", async () => {
		await edit(1, "Subtitle 2");
		await tool.run("paragraph.outline-promote");
		expect(outline().slice(0, 3)).toEqual(["A", "a", "B"]);
		expect(tool.state().slides[1]?.layout).toBe("Title and Content");
	});

	it("joins a title and its text to the slide before without asking, with nothing else to lose", async () => {
		await edit(2, "Title 1", 1);
		await tool.run("paragraph.outline-demote");
		expect(outline()).toEqual(["A", "-a", "-B", "-b1", "--b2", "-b3", "C"]);
		expect(tool.state().selection.text).toMatchObject({ start: 3, end: 3 });
	});

	it("asks before notes are lost, and gives a slide without text below its title a place for some", async () => {
		await tool.run("slide.new", { layout: "Title Only" });
		await tool.run("slide.notes", { text: "Speak slowly" });
		await edit(4, "Title 1");
		await expect(tool.run("paragraph.outline-demote")).rejects.toThrow("Do you want to continue?");
		expect(tool.state().problem).toBeNull();
		await expect(tool.run("paragraph.outline-demote", { confirm: 1 })).rejects.toThrow();
		expect(tool.state().slides).toHaveLength(4);
		await tool.run("paragraph.outline-demote", { confirm: true });
		await tool.run("text.type", { text: "c" });
		expect(outline().slice(-2)).toEqual(["C", "-c"]);
		expect(tool.state().slides[2]?.layout).toBe("Title and Content");
	});

	it("keeps the links of text that goes to another slide", async () => {
		await tool.run("slide.select", { slide: 2 });
		await tool.run("text.select", { object: "Content Placeholder 2", start: 0, end: 2 });
		await tool.run("insert.link", { address: "https://example.com/" });
		await tool.run("text.edit", { object: "Content Placeholder 2", at: 1 });
		await tool.run("paragraph.outline-promote");
		await tool.open([await tool.save()]);
		await edit(3, "Title 1", 1);
		expect(await tool.run("edit.open-link")).toBe("https://example.com/");
	});

	it("is disabled where it changes nothing, and outside the Outline", async () => {
		await edit(1, "Title 1");
		expect(isDisabled("paragraph.outline-promote")).toBe(true);
		expect(isDisabled("paragraph.outline-demote")).toBe(true);
		await edit(2, "Content Placeholder 2");
		expect(isDisabled("paragraph.outline-promote")).toBe(false);
		await tool.run("view.normal");
		await edit(2, "Content Placeholder 2");
		expect(isDisabled("paragraph.outline-promote")).toBe(true);
	});
});

describe("Move Up and Move Down", () => {
	it("moves lines through their text and on to the slides beside it", async () => {
		await edit(2, "Content Placeholder 2", 7);
		await tool.run("paragraph.outline-move-up");
		await tool.run("paragraph.outline-move-up");
		expect(outline()).toEqual(["A", "-a", "B", "-b3", "-b1", "--b2", "C"]);
		await tool.run("paragraph.outline-move-up");
		expect(outline()).toEqual(["A", "-a", "-b3", "B", "-b1", "--b2", "C"]);
		expect(tool.state().selection.text).toMatchObject({ start: 3, end: 3 });
		await tool.run("paragraph.outline-move-down");
		expect(outline()).toEqual(["A", "-a", "B", "-b3", "-b1", "--b2", "C"]);
	});

	it("moves a title past a line, and a collapsed slide past a slide", async () => {
		await edit(2, "Title 1");
		await tool.run("paragraph.outline-move-down");
		expect(outline()).toEqual(["A", "-a", "-b1", "B", "--b2", "-b3", "C"]);
		await tool.run("paragraph.outline-move-up");
		expect(outline()).toEqual(["A", "-a", "B", "-b1", "--b2", "-b3", "C"]);
		await tool.run("view.outline-collapse");
		await tool.run("paragraph.outline-move-down");
		expect(outline()).toEqual(["A", "-a", "C", "B"]);
		expect(isDisabled("paragraph.outline-move-down")).toBe(true);
	});
});

describe("Enter in a title", () => {
	it("starts a slide with what comes after the text cursor", async () => {
		await edit(2, "Title 1", 0);
		await tool.run("text.type", { text: "New\nx" });
		expect(outline()).toEqual(["A", "-a", "New", "-b1", "--b2", "-b3", "xB", "C"]);
		expect(tool.state().selection.text).toMatchObject({ start: 1, end: 1 });
		await tool.run("edit.undo");
		expect(tool.state().slides).toHaveLength(3);
	});

	it("starts no more slides than a person would, and none in Normal view", async () => {
		await edit(3, "Title 1");
		await expect(tool.run("text.type", { text: "\n".repeat(1e5) })).rejects.toThrow("at most");
		expect(tool.state().slides).toHaveLength(3);
		await tool.run("view.normal");
		await edit(3, "Title 1");
		await tool.run("text.type", { text: "\nD" });
		expect(tool.state().slides).toHaveLength(3);
	});
});

describe("Collapse and Expand", () => {
	it("hides and shows body text, taking the text cursor to the title", async () => {
		await edit(2, "Content Placeholder 2");
		await tool.run("view.outline-collapse");
		expect(outline()).toEqual(["A", "-a", "B", "C"]);
		expect(tool.state().selection.editing).toBe("Title 1");
		await tool.run("view.outline-expand");
		await tool.run("view.outline-collapse-all");
		expect(outline()).toEqual(["A", "B", "C"]);
		expect(isDisabled("view.outline-collapse-all")).toBe(true);
		await tool.run("view.outline-expand-all");
		expect(isDisabled("view.outline-expand-all")).toBe(true);
	});
});
