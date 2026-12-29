// @vitest-environment node
import { beforeEach, describe, expect, it } from "vitest";
import { createSession } from "../../headless.ts";

let tool: ReturnType<typeof createSession>;

const shapes = () => tool.state().slides[0]?.objects.slice(-2) ?? [];
const frames = () =>
	shapes().map(({ left, top, width, height }) => [left, top, width, height].map(Math.round));
const settings = (command: string, typed?: Record<string, unknown>) =>
	tool.run("dialog.settings", { command, ...(typed === undefined ? {} : { settings: typed }) });

async function draw(shape: string, from: [number, number], to: [number, number]): Promise<void> {
	await tool.run("shape.choose", { shape });
	await tool.run("shape.draw", { x: from[0], y: from[1], toX: to[0], toY: to[1] });
}

beforeEach(async () => {
	tool = createSession();
	await tool.run("file.new");
	await draw("Rectangle", [100, 100], [300, 200]);
	await draw("Oval", [400, 100], [500, 200]);
	await tool.run("object.select", { objects: shapes().map(({ name }) => name) });
});

describe("object.size", () => {
	it("sizes each selected object from its own top left corner, in one undo step", async () => {
		await tool.run("object.size", { width: 50, scaleHeight: 200, rotation: -45 });
		expect(frames()).toEqual([
			[100, 100, 50, 200],
			[400, 100, 50, 200],
		]);
		expect(shapes().map(({ rotation }) => rotation)).toEqual([315, 315]);
		await tool.run("edit.undo");
		expect(frames()[0]).toEqual([100, 100, 200, 100]);
	});

	it("keeps the proportions of each object once they are locked, until they are not", async () => {
		await tool.run("object.size", { lockAspectRatio: true, height: 50 });
		expect(frames()).toEqual([
			[100, 100, 100, 50],
			[400, 100, 50, 50],
		]);
		await tool.run("object.size", { lockAspectRatio: false });
		await tool.run("object.size", { width: 10 });
		expect(frames()[1]).toEqual([400, 100, 10, 50]);
	});

	it("shows what the objects share, and what a length makes of a locked shape", async () => {
		expect(await settings("object.size")).toMatchObject({
			width: null,
			height: 100,
			lockAspectRatio: false,
		});
		await tool.run("object.select", { objects: [shapes()[0]?.name] });
		expect(await settings("object.size", { width: 40, lockAspectRatio: true })).toMatchObject({
			width: 40,
			height: 20,
			lockAspectRatio: true,
		});
	});
});

describe("object.position", () => {
	it("sets one part of the position, and leaves the other", async () => {
		await tool.run("object.position", { x: 10 });
		await tool.run("object.position", { y: -20, yFrom: "centre" });
		expect(frames()).toEqual([
			[10, 250, 200, 100],
			[10, 250, 100, 100],
		]);
		expect(await settings("object.position", { xFrom: "centre" })).toEqual({
			x: -470,
			y: 250,
			xFrom: "centre",
			yFrom: "top-left",
		});
	});
});

describe("format.shape-pane", () => {
	it("opens on the tab that holds the section, and at the one opened last", async () => {
		await tool.run("format.shape-pane", { section: "text-box" });
		expect(tool.state().taskPaneTab).toBe("Text Options");
		await tool.run("format.shape-pane", { section: "position" });
		await tool.run("format.shape-pane");
		expect(tool.state()).toMatchObject({
			taskPane: "Format Shape",
			taskPaneTab: "Shape Options",
		});
	});
});

it("answers bad arguments with a problem and changes nothing", async () => {
	const { problem: _, ...before } = tool.state();
	const calls: [string, Record<string, unknown>][] = [
		["object.size", {}],
		["object.size", { width: -1 }],
		["object.size", { height: 1e9 }],
		["object.size", { scaleWidth: "50" }],
		["object.size", { scaleWidth: 10_000, height: 100_000, width: 100_000 }],
		["object.size", { width: 10, lockAspectRatio: "yes" }],
		["object.position", {}],
		["object.position", { x: 1e9 }],
		["object.position", { x: 1, yFrom: "bottom" }],
		["format.shape-pane", { section: 3 }],
	];
	for (const [command, args] of calls) {
		await expect(tool.run(command, args), JSON.stringify(args)).rejects.toThrow();
		const { problem, ...after } = tool.state();
		expect(problem, command).toBeTruthy();
		expect(after).toEqual(before);
	}
});
