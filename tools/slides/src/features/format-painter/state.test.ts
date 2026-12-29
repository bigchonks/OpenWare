// @vitest-environment node
import { beforeEach, describe, expect, it } from "vitest";
import { createSession } from "../../headless.ts";
import { objectNamed } from "../../model/object-selection.ts";

let tool: ReturnType<typeof createSession>;

beforeEach(async () => {
	tool = createSession();
	await tool.run("file.new");
	await tool.run("slide.layout", { layout: "Title Only" });
	await tool.run("text.edit", { object: "Title 1" });
	await tool.run("text.type", { text: "one two" });
});

/** Draws a shape with its top-left corner at a point, and gives its name. */
async function draw(shape: string, x: number, y: number): Promise<string> {
	await tool.run("shape.choose", { shape });
	await tool.run("shape.draw", { x, y, toX: x + 100, toY: y + 60 });
	return tool.state().selection.objects[0] ?? "";
}

const select = (...objects: string[]) => tool.run("object.select", { objects });
const runsOf = (name: string) => objectNamed(name).text?.paragraphs[0]?.runs ?? [];

describe("format.paste-formatting", () => {
	it("gives the whole look of a shape and leaves its own place, shape and text", async () => {
		const from = await draw("Oval", 100, 200);
		await tool.run("shape.fill-gradient", { variation: "Linear Down" });
		await tool.run("shape.line", { width: 5, dash: "dash" });
		await tool.run("shape.glow", { size: 6 });
		const to = await draw("Rectangle", 300, 200);
		await tool.run("text.edit", { object: to });
		await tool.run("text.type", { text: "kept" });
		const before = objectNamed(to);
		await select(from);
		await tool.run("format.copy-formatting");
		await select(to);
		await tool.run("format.paste-formatting");
		const [source, after] = [objectNamed(from), objectNamed(to)];
		expect(after.fill).toEqual(source.fill);
		expect(after.line).toMatchObject({ width: 5, dash: "dash", colour: source.line.colour });
		expect(after.effects.glow).toEqual(source.effects.glow);
		expect(after.geometry).toEqual(before.geometry);
		expect([after.left, after.top]).toEqual([before.left, before.top]);
		expect(runsOf(to).map((run) => run.text)).toEqual(["kept"]);
		expect(tool.state().history.undo[0]).toBe("Paste Formatting");
	});

	it("gives a line the outline of a shape and no fill", async () => {
		const from = await draw("Rectangle", 100, 200);
		await tool.run("shape.line", { width: 3 });
		await tool.run("format.copy-formatting");
		const line = await draw("Line", 300, 200);
		await tool.run("format.paste-formatting");
		expect(objectNamed(line).line).toMatchObject({
			width: 3,
			colour: objectNamed(from).line.colour,
		});
		expect(objectNamed(line).fill.kind).toBe("none");
	});

	it("gives selected text the formatting of other text, and a whole paragraph's alignment", async () => {
		const shape = await draw("Rectangle", 100, 200);
		await tool.run("text.edit", { object: shape });
		await tool.run("text.type", { text: "plain words" });
		await tool.run("text.select", { object: "Title 1", start: 0, end: 7 });
		await tool.run("text.italic");
		await tool.run("paragraph.align-right");
		await tool.run("format.copy-formatting");
		await tool.run("text.select", { object: shape, start: 0, end: 5 });
		await tool.run("format.paste-formatting");
		const [title] = runsOf("Title 1");
		expect(runsOf(shape).map((run) => [run.text, run.italic, run.size, run.font])).toEqual([
			["plain", true, title?.size, title?.font],
			[" words", false, 18, runsOf(shape)[1]?.font],
		]);
		expect(objectNamed(shape).text?.paragraphs[0]?.align).toBe("r");
	});

	it("leaves the alignment where only some of a paragraph was copied", async () => {
		await tool.run("text.select", { object: "Title 1", start: 0, end: 3 });
		await tool.run("paragraph.align-right");
		await tool.run("format.copy-formatting");
		const shape = await draw("Rectangle", 100, 200);
		await tool.run("format.paste-formatting");
		expect(objectNamed(shape).text?.paragraphs[0]?.align).toBe("ctr");
	});

	it("gives formatting copied in another presentation", async () => {
		await draw("Rectangle", 100, 200);
		await tool.run("shape.fill", { colour: "#123456" });
		await tool.run("format.copy-formatting");
		await tool.run("file.new", { unsaved: "discard" });
		const shape = await draw("Oval", 100, 200);
		await tool.run("format.paste-formatting");
		expect(objectNamed(shape).fill.colour?.hex).toBe("#123456");
	});
});

describe("format.painter", () => {
	it("paints as one step of its own name, which cannot be repeated", async () => {
		const from = await draw("Rectangle", 100, 200);
		await tool.run("shape.fill", { colour: "Accent 4" });
		const to = await draw("Oval", 300, 200);
		await select(from);
		await tool.run("format.painter");
		await select(to);
		expect(objectNamed(to).fill.colour?.theme).toBe("Accent 4");
		const { history, disabled, painter } = tool.state();
		expect([history.undo[0], painter]).toEqual(["Format Painter", "off"]);
		expect(disabled).toContain("edit.redo");
		await tool.run("edit.undo");
		expect(objectNamed(to).fill.colour?.theme).toBe("Accent 1");
	});

	it("turns off when it runs again, and Escape leaves the selection", async () => {
		await select("Title 1");
		await tool.run("format.painter");
		expect(tool.state().painter).toBe("once");
		await tool.run("format.painter");
		expect(tool.state().painter).toBe("off");
		await tool.run("format.painter-locked");
		await tool.run("format.painter-locked");
		expect(tool.state().painter).toBe("off");
		await tool.run("format.painter-locked");
		await tool.run("select.none");
		expect([tool.state().painter, tool.state().selection.objects]).toEqual(["off", ["Title 1"]]);
	});

	it("waits past a text cursor and a click beside every object", async () => {
		await tool.run("text.select", { object: "Title 1", start: 0, end: 3 });
		await tool.run("format.painter");
		await tool.run("text.select", { start: 0, end: 3 });
		await tool.run("text.select", { start: 5, end: 5 });
		await select();
		expect(tool.state().painter).toBe("once");
	});

	it("paints the cells of a table and only the object that Ctrl and a click adds", async () => {
		await tool.run("table.insert", { columns: 2, rows: 2 });
		const [table = ""] = tool.state().selection.objects;
		await tool.run("text.edit", { object: table });
		await tool.run("text.type", { text: "cell" });
		const shape = await draw("Rectangle", 100, 200);
		await select("Title 1");
		await tool.run("format.painter-locked");
		await select(table);
		const cell = objectNamed(table).table?.cells[0]?.[0];
		expect(cell?.text.paragraphs[0]?.runs[0]?.size).toBe(runsOf("Title 1")[0]?.size);
		await select(shape);
		const title = objectNamed("Title 1").source;
		await tool.run("select.none");
		await select("Title 1");
		await tool.run("format.painter");
		await tool.run("object.select", { objects: [shape], mode: "toggle" });
		expect(objectNamed("Title 1").source).toBe(title);
		expect(tool.state().selection.objects).toHaveLength(2);
	});

	it("turns off as another presentation opens", async () => {
		await select("Title 1");
		await tool.run("format.painter");
		await tool.run("file.new", { unsaved: "discard" });
		expect(tool.state().painter).toBe("off");
	});
});
