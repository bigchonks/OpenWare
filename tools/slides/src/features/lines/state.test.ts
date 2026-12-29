// @vitest-environment node
import { strFromU8, strToU8, unzipSync, zipSync } from "fflate";
import { beforeEach, describe, expect, it } from "vitest";
import { createSession } from "../../headless.ts";

let tool: ReturnType<typeof createSession>;

const objects = () => tool.state().slides[0]?.objects ?? [];
const named = (name: string) => objects().find((object) => object.name === name);

beforeEach(async () => {
	tool = createSession();
	await tool.run("file.new");
	await tool.run("shape.draw", { shape: "Rectangle", x: 100, y: 200, toX: 200, toY: 260 });
	await tool.run("shape.draw", { shape: "Oval", x: 400, y: 200, toX: 480, toY: 280 });
});

/** Draws a connector from the rectangle's right to the oval's left. */
async function join(shape = "Connector: Elbow"): Promise<string> {
	await tool.run("shape.draw", { shape, x: 203, y: 230, toX: 398, toY: 241 });
	return tool.state().selection.objects[0] ?? "";
}

describe("connectors", () => {
	it("follow the shapes they join as these turn, resize and are undone", async () => {
		const name = await join();
		expect(named(name)).toMatchObject({
			ends: { start: { x: 200, y: 230 }, end: { x: 400, y: 240 } },
			glue: { start: "Rectangle 3", end: "Oval 4" },
		});
		await tool.run("object.select", { objects: ["Rectangle 3"] });
		await tool.run("arrange.rotate-right");
		expect(named(name)?.ends?.start.x).toBeCloseTo(150);
		expect(named(name)?.ends?.start.y).toBeCloseTo(280);
		await tool.run("edit.undo");
		expect(named(name)?.ends?.start).toEqual({ x: 200, y: 230 });
		await tool.run("edit.redo");
		expect(named(name)?.ends?.start.y).toBeCloseTo(280);
		expect(named(name)?.ends?.end.x).toBeCloseTo(400);
	});

	it("come loose when they are moved away alone, and stay glued when a shape goes with them", async () => {
		const name = await join("Line");
		await tool.run("object.select", { objects: [name, "Rectangle 3"] });
		await tool.run("object.nudge", { direction: "up" });
		expect(named(name)?.glue).toEqual({ start: "Rectangle 3", end: "Oval 4" });
		expect(named(name)?.ends?.start.y).toBeCloseTo(224);
		expect(named(name)?.ends?.end.y).toBeCloseTo(240);
		await tool.run("object.select", { objects: [name] });
		await tool.run("object.nudge", { direction: "up" });
		expect(named(name)?.glue).toEqual({ start: null, end: null });
	});

	it("leave a shape upright from its top or bottom", async () => {
		const elbow = { shape: "Connector: Elbow", x: 150, y: 260 };
		await tool.run("shape.draw", { ...elbow, toX: 300, toY: 400 });
		const [name = ""] = tool.state().selection.objects;
		expect(named(name)).toMatchObject({ rotation: 90 });
		expect(named(name)?.ends?.start.y).toBeCloseTo(260);
		expect(named(name)?.ends?.end.x).toBeCloseTo(300);
	});

	it("keep their glue and paths in the file", async () => {
		await join("Connector: Curved");
		const points = [
			[500, 400],
			[600, 300],
			[700, 420],
		];
		await tool.run("shape.draw-path", { shape: "Curve", points, closed: true });
		const before = objects();
		await tool.open([await tool.save()]);
		expect(objects()).toEqual(before);
	});
});

describe("paths", () => {
	it("give lines their points to join", async () => {
		const points = [
			[500, 300],
			[600, 300],
			[550, 400],
		];
		await tool.run("shape.draw-path", { shape: "Freeform: Shape", points, closed: true });
		await tool.run("shape.draw", { shape: "Line", x: 100, y: 450, toX: 552, toY: 403 });
		const [name = ""] = tool.state().selection.objects;
		expect(named(name)?.glue?.end).toBe("Freeform: Shape 5");
		expect(named(name)?.ends?.end.y).toBeCloseTo(400);
	});

	it("answers bad arguments with a problem and changes nothing", async () => {
		await join();
		const { problem: _, ...before } = tool.state();
		const [shape, places] = [
			"Curve",
			[
				[1, 2],
				[3, 4],
			],
		];
		const calls: [string, Record<string, unknown>][] = [
			["shape.draw-path", {}],
			["shape.draw-path", { shape: "Oval", points: places }],
			["shape.draw-path", { shape, points: 1e9 }],
			["shape.draw-path", { shape, points: [[1, 2]] }],
			["shape.draw-path", { shape, points: [...places, [1e12, 0]] }],
			["shape.draw-path", { shape, points: [places[0], places[0]] }],
			["shape.draw-path", { shape, points: places, closed: true }],
			["shape.draw", { shape, x: 1, y: 2 }],
			["shape.move-end", { end: "middle", x: 1, y: 2 }],
			["shape.move-end", { end: "start", x: 1 }],
			["shape.move-end", { end: "start", x: Number.NaN, y: 2 }],
		];
		for (const [command, args] of calls) {
			await expect(tool.run(command, args), JSON.stringify(args)).rejects.toThrow();
			const { problem, ...after } = tool.state();
			expect(problem, command).toBeTruthy();
			expect(after).toEqual(before);
		}
	});
});

describe("a damaged file", () => {
	const SLIDE = "ppt/slides/slide1.xml";

	/** Opens what is drawn again, with its slide's XML changed. */
	async function reopen(change: (xml: string) => string): Promise<void> {
		const file = await tool.save();
		const parts = unzipSync(file.bytes);
		const xml = strFromU8(parts[SLIDE] ?? new Uint8Array());
		const bytes = zipSync({ ...parts, [SLIDE]: strToU8(change(xml)) });
		await tool.open([{ ...file, bytes }]);
	}

	it("opens with glue to what is not there, and its shapes still move", async () => {
		const name = await join();
		await reopen((xml) =>
			xml
				.replace(/<a:stCxn [^>]*>/, '<a:stCxn id="999" idx="0"/>')
				.replace(/(<a:endCxn id="\d+") idx="\d+"/, '$1 idx="4000000000"'),
		);
		await tool.run("object.select", { objects: ["Oval 4"] });
		await tool.run("object.nudge", { direction: "up" });
		expect(named(name)?.ends?.start.y).toBeCloseTo(230);
		expect(named(name)?.ends?.end.y).toBeCloseTo(234);
	});

	it("opens with a connector that is glued to itself", async () => {
		const name = await join();
		await reopen((xml) => {
			const [, id = ""] = /<p:cNvPr id="(\d+)" name="Connector/.exec(xml) ?? [];
			return xml.replace(/(<a:(?:st|end)Cxn) id="\d+"/g, `$1 id="${id}"`);
		});
		await tool.run("object.select", { objects: [name] });
		await tool.run("object.nudge", { direction: "up" });
		expect(named(name)?.ends?.start.y).toBeCloseTo(224);
	});

	it("opens with sites that lie nowhere, which nothing is glued to", async () => {
		const points = [
			[500, 300],
			[600, 300],
			[550, 400],
		];
		await tool.run("shape.draw-path", { shape: "Freeform: Shape", points, closed: true });
		await reopen((xml) => xml.replace(/fmla="\*\/ [^"]*"/g, 'fmla="*/ 1 w 0"'));
		await tool.run("shape.draw", { shape: "Line", x: 300, y: 450, toX: 552, toY: 403 });
		const [name = ""] = tool.state().selection.objects;
		expect(named(name)?.ends?.end).toEqual({ x: 552, y: 403 });
		expect(named(name)?.glue).toEqual({ start: null, end: null });
	});
});
