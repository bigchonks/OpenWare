// @vitest-environment node
import { beforeEach, describe, expect, it } from "vitest";
import { createSession } from "../../headless.ts";
import { hasUnsavedChanges } from "../../model/document.ts";

let tool: ReturnType<typeof createSession>;

const history = () => tool.state().history;
const names = () => tool.state().slides[0]?.objects.map((object) => object.name);
const isDisabled = (command: string) => tool.state().disabled.includes(command);

/** What an object of the first slide reads. */
function textOf(name: string): string | undefined {
	const object = tool.state().slides[0]?.objects.find((each) => each.name === name);
	return object?.text?.paragraphs
		.map(({ runs }) => runs.map(({ text }) => text).join(""))
		.join("\n");
}

async function type(...texts: string[]): Promise<void> {
	for (const text of texts) await tool.run("text.type", { text });
}

async function draw(shape: string, x: number): Promise<void> {
	await tool.run("shape.choose", { shape });
	await tool.run("shape.draw", { x, y: 100 });
}

beforeEach(async () => {
	tool = createSession();
	await tool.run("file.new");
});

describe("typing", () => {
	beforeEach(() => tool.run("text.edit", { object: "Title 1" }));

	it("is undone a word at a time, and leaves the text cursor where it was", async () => {
		await type("N", "e", "w", " ", "p", "l", "a", "n");
		expect(history().undo).toEqual(["Typing", "Typing"]);
		await tool.run("edit.undo");
		expect(textOf("Title 1")).toBe("New ");
		expect(tool.state().selection).toMatchObject({
			editing: "Title 1",
			text: { start: 4, end: 4 },
		});
		await tool.run("edit.redo");
		expect(textOf("Title 1")).toBe("New plan");
	});

	it("starts another step where the text cursor was moved", async () => {
		await type("a", "b");
		await tool.run("text.move", { direction: "back" });
		await type("c");
		expect(textOf("Title 1")).toBe("acb");
		expect(history().undo).toHaveLength(2);
	});

	it("is repeated whole, and only at a text cursor", async () => {
		await type("a", "b");
		expect(history().redoItem).toBe("Repeat Typing");
		await tool.run("edit.redo");
		expect(textOf("Title 1")).toBe("abab");
		await tool.run("select.none");
		expect(history().redoItem).toBe("Redo");
		expect(isDisabled("edit.redo")).toBe(true);
	});
});

describe("a text box", () => {
	it("left empty is no change", async () => {
		await draw("Text Box", 100);
		expect(history().undo).toEqual(["Insert Shape"]);
		await tool.run("select.none");
		expect(history().undo).toEqual([]);
		expect(hasUnsavedChanges()).toBe(false);
	});

	it("comes back as it was fitted to its text", async () => {
		await draw("Text Box", 100);
		await type("Hello");
		const typed = tool.state().slides;
		await tool.run("edit.undo");
		await tool.run("edit.redo");
		expect(tool.state().slides).toEqual(typed);
		expect(history().undo).toEqual(["Typing", "Insert Shape"]);
	});
});

describe("Undo and Redo", () => {
	it("leave the presentation unsaved only where it differs from its file", async () => {
		await draw("Oval", 100);
		await tool.save();
		await tool.run("edit.undo");
		expect(hasUnsavedChanges()).toBe(true);
		await tool.run("edit.redo");
		expect(hasUnsavedChanges()).toBe(false);
	});

	it("keep the type the presentation was saved as", async () => {
		await draw("Oval", 100);
		await tool.save({ format: "potx" });
		await tool.run("edit.undo");
		expect((await tool.save()).name).toMatch(/\.potx$/);
	});

	it("show the slide whose notes changed", async () => {
		await tool.run("slide.new");
		await tool.run("slide.notes", { slide: 1, text: "Welcome" });
		expect(tool.state().current).toBe(2);
		await tool.run("edit.undo");
		expect(tool.state().current).toBe(1);
		expect(tool.state().slides[0]?.notes).toBe("");
	});

	it("select no objects in a view that shows none", async () => {
		await draw("Oval", 100);
		await tool.run("arrange.rotate-right");
		await tool.run("view.slide-sorter");
		await tool.run("edit.undo");
		expect(tool.state().selection).toMatchObject({ objects: [], pane: "slides" });
	});

	it("forget what was undone once something else changes", async () => {
		await draw("Oval", 100);
		await tool.run("edit.undo");
		await draw("Rectangle", 200);
		expect(history()).toEqual({
			undo: ["Insert Shape"],
			undoItem: "Undo Insert Shape",
			redoItem: "Repeat Insert Shape",
		});
	});

	it("refuse a step that the list does not hold", async () => {
		await draw("Oval", 100);
		for (const step of [undefined, 0, 2, 1e9, 0.5, "1"]) {
			await expect(tool.run("edit.undo-to", { step })).rejects.toThrow();
		}
		expect(history().undo).toHaveLength(1);
	});
});

describe("Repeat", () => {
	it("draws the same shape again", async () => {
		await draw("Oval", 100);
		await tool.run("edit.redo");
		expect(names()?.slice(-2)).toEqual(["Oval 3", "Oval 4"]);
		expect(tool.state().problem).toBeNull();
	});

	it("has no use for a drag", async () => {
		await draw("Oval", 100);
		await tool.run("object.drag", { x: 110, y: 110, toX: 300, toY: 300, alt: true });
		expect(history()).toMatchObject({ undoItem: "Undo Move", redoItem: "Redo" });
	});
});
