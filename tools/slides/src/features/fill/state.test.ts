// @vitest-environment node
import { beforeEach, describe, expect, it } from "vitest";
import { createSession } from "../../headless.ts";

let tool: ReturnType<typeof createSession>;

beforeEach(async () => {
	tool = createSession();
	await tool.run("file.new");
	await tool.run("object.select", { objects: ["Title 1"] });
});

const fills = () => (tool.state().slides[0]?.objects ?? []).map((object) => object.fill);

describe("the fill commands", () => {
	it("fills every selected shape, and shows the slide's background through them", async () => {
		await tool.run("select.all");
		await tool.run("shape.fill", { colour: "Accent 2, Darker 25%", transparency: 30 });
		for (const fill of fills()) {
			expect(fill.colour).toMatchObject({ theme: "Accent 2, Darker 25%", transparency: 30 });
		}
		await tool.run("shape.fill-background");
		expect(fills().map((fill) => fill.kind)).toEqual(["background", "background"]);
		await tool.run("shape.no-fill");
		expect(fills().map((fill) => fill.kind)).toEqual(["none", "none"]);
	});

	it("keeps the fills in the file", async () => {
		await tool.run("shape.fill-background");
		await tool.run("object.select", { objects: ["Subtitle 2"] });
		await tool.run("shape.fill", { colour: "Purple" });
		const before = fills();
		await tool.open([await tool.save()]);
		expect(fills()).toEqual(before);
	});

	it("remembers a picked colour, and picks the background's through a shape filled with it", async () => {
		await tool.run("shape.fill", { colour: "#112233" });
		await tool.run("shape.fill-background");
		const title = tool.state().slides[0]?.objects[0];
		const point = { x: (title?.left ?? 0) + 5, y: (title?.top ?? 0) + 5 };
		await tool.run("shape.fill-eyedropper", point);
		expect(fills()[0]?.colour?.hex).toBe("#FFFFFF");
		expect(tool.state().recentColours).toEqual(["#FFFFFF", "#112233"]);
	});

	it("opens the Format Shape pane, which stays open as the selection changes", async () => {
		expect(tool.state().taskPane).toBeNull();
		await tool.run("format.shape-pane");
		await tool.run("select.none");
		expect(tool.state().taskPane).toBe("Format Shape");
		expect(tool.state().disabled).toContain("format.shape-pane");
		expect(createSession().state().taskPane).toBeNull();
	});

	it("answers bad arguments with a problem and changes nothing", async () => {
		const { problem: _, ...before } = tool.state();
		const calls: [string, Record<string, unknown>][] = [
			["shape.fill", {}],
			["shape.fill", { colour: 7 }],
			["shape.fill", { colour: "Automatic" }],
			["shape.fill", { colour: "Red", transparency: 101 }],
			["shape.fill", { colour: "#112233", transparency: Number.NaN }],
			["shape.fill-eyedropper", {}],
			["shape.fill-eyedropper", { x: 1e12, y: 10 }],
			["shape.fill-eyedropper", { x: 10, y: -1 }],
			["format.shape-pane", { section: "nowhere" }],
		];
		for (const [command, args] of calls) {
			await expect(tool.run(command, args), JSON.stringify(args)).rejects.toThrow();
			const { problem, ...after } = tool.state();
			expect(problem, command).toBeTruthy();
			expect(after).toEqual(before);
		}
	});
});
