// @vitest-environment node
import { beforeEach, describe, expect, it } from "vitest";
import { createSession } from "../../headless.ts";
import { selectedShapes } from "../../model/object-selection.ts";
import { findChild } from "../../model/xml.ts";
import { shownStyle, styleGroups } from "./state.ts";

let tool: ReturnType<typeof createSession>;

beforeEach(async () => {
	tool = createSession();
	await tool.run("file.new");
	await tool.run("shape.draw", { shape: "Oval", x: 100, y: 100 });
});

const objects = () => tool.state().slides[0]?.objects ?? [];
const drawn = () => objects().at(-1);

describe("shape.style", () => {
	it("shows every style of the gallery as the one the shape has", async () => {
		expect(shownStyle()).toBe("Coloured Fill - Accent 1");
		const names = styleGroups.flatMap(({ rows }) => rows.flat().map(({ name }) => name));
		expect(names).toHaveLength(77);
		for (const style of names) {
			await tool.run("shape.style", { style });
			expect(shownStyle()).toBe(style);
		}
	});

	it("takes the shape's own look away and keeps the style in the file", async () => {
		await tool.run("shape.fill-background");
		await tool.run("shape.outline", { colour: "Red" });
		await tool.run("shape.style", { style: "Semi-transparent, No Outline - Accent 3" });
		expect(drawn()?.fill.colour).toMatchObject({ theme: "Accent 3", transparency: 50 });
		expect(drawn()?.line.kind).toBe("none");
		const [source] = selectedShapes().map((shape) => shape.source);
		expect(
			source?.children.map((child) => (typeof child === "string" ? child : child.name)),
		).toEqual(["p:nvSpPr", "p:spPr", "p:style", "p:txBody"]);
		expect(findChild(source, "p:spPr/a:ln")).toBeUndefined();
		const before = drawn();
		await tool.open([await tool.save()]);
		expect(drawn()).toEqual(before);
	});

	it("styles a placeholder, and is one step to undo", async () => {
		await tool.run("object.select", { objects: ["Title 1"] });
		await tool.run("shape.style", { style: "Coloured Outline - Dark 1" });
		expect(objects()[0]?.line.colour?.theme).toBe("Text 1");
		expect(tool.state().history.undo[0]).toBe("Shape Styles");
		await tool.run("edit.undo");
		expect(objects()[0]?.line.kind).toBe("none");
	});

	it("answers a style it does not have with a problem and changes nothing", async () => {
		const before = tool.state().slides;
		for (const style of [undefined, 7, "", "Coloured Fill", "Coloured Fill - Accent 7", ["x"]]) {
			await expect(tool.run("shape.style", { style })).rejects.toThrow();
			expect(tool.state().problem).toBeTruthy();
			expect(tool.state().slides).toEqual(before);
		}
	});
});
