// @vitest-environment node
import { strFromU8, unzipSync } from "fflate";
import { beforeEach, describe, expect, it } from "vitest";
import { createSession } from "../../headless.ts";

let tool: ReturnType<typeof createSession>;

const objects = () => tool.state().slides[0]?.objects ?? [];
const named = (name: string) => objects().find((object) => object.name === name);
const points = () => (tool.state().editPoints?.points ?? []).map(({ x, y }) => [x, y]);

async function savedSlide(): Promise<string> {
	const { bytes } = await tool.save();
	return strFromU8(unzipSync(bytes)["ppt/slides/slide1.xml"] ?? new Uint8Array());
}

async function draw(shape: string, [x, y, toX, toY]: readonly number[]): Promise<string> {
	await tool.run("shape.draw", { shape, x, y, toX, toY });
	return tool.state().selection.objects[0] ?? "";
}

beforeEach(async () => {
	tool = createSession();
	await tool.run("file.new");
});

describe("shape.adjust", () => {
	it("follows the pointer on a shape that is turned and flipped", async () => {
		const name = await draw("Rectangle: Rounded Corners", [100, 100, 300, 200]);
		await tool.run("arrange.flip-horizontal");
		await tool.run("arrange.rotate-right");
		// The corner that was the top left one is the bottom right one now.
		await tool.run("shape.adjust", { handle: 0, x: 250, y: 225 });
		expect(await savedSlide()).toContain('<a:gd name="adj" fmla="val 25000"/>');
		expect(named(name)).toMatchObject({ left: 100, top: 100, rotation: 90 });
	});

	it("is disabled for a shape without adjustments and refuses a handle that is not there", async () => {
		await draw("Oval", [100, 100, 300, 200]);
		expect(tool.state().disabled).toContain("shape.adjust");
		await draw("Cube", [400, 100, 500, 200]);
		await expect(tool.run("shape.adjust", { handle: 1, x: 0, y: 0 })).rejects.toThrow("handle");
	});
});

describe("editing points", () => {
	it("keeps the other points where they are on a turned and flipped shape", async () => {
		await draw("Right Triangle", [100, 100, 300, 200]);
		await tool.run("arrange.flip-vertical");
		await tool.run("arrange.rotate-right");
		await tool.run("shape.edit-points");
		const before = points();
		await tool.run("shape.move-point", { point: 1, x: 420, y: 330 });
		const after = points();
		expect(after).toHaveLength(3);
		for (const [index, [x = 0, y = 0]] of after.entries()) {
			const [wasX = 0, wasY = 0] = index === 1 ? [420, 330] : (before[index] ?? []);
			expect(x).toBeCloseTo(wasX, 2);
			expect(y).toBeCloseTo(wasY, 2);
		}
		await tool.run("edit.undo");
		expect(points()).toEqual(before);
		await tool.run("select.none");
		expect(tool.state().editPoints).toBeNull();
	});

	it("draws an oval through four points and splits its curves", async () => {
		const name = await draw("Oval", [100, 100, 300, 200]);
		await tool.run("shape.edit-points", { on: true });
		expect(points()).toHaveLength(4);
		await tool.run("shape.add-point", { x: 270, y: 115 });
		expect(points()).toHaveLength(5);
		const oval = named(name);
		expect(oval?.left).toBeCloseTo(100, 1);
		expect(oval?.width).toBeCloseTo(200, 1);
	});

	it("bends the outline at Smooth and Straight Points, and moves their handles", async () => {
		const name = await draw("Rectangle", [100, 100, 300, 200]);
		await tool.run("shape.edit-points", { on: true });
		await tool.run("shape.point-type", { point: 1, type: "smooth" });
		expect(await savedSlide()).toContain("a:cubicBezTo");
		expect(named(name)?.width).toBeGreaterThan(200);
		await tool.run("shape.move-point", { point: 1, handle: "after", x: 330, y: 100 });
		await tool.run("shape.point-type", { point: 1, type: "corner" });
		await tool.run("shape.move-point", { point: 1, handle: "before", x: 300, y: 60 });
		await tool.run("shape.point-type", { point: 1, type: "straight" });
		expect(points()).toHaveLength(4);
		await expect(
			tool.run("shape.move-point", { point: 3, handle: "after", x: 1, y: 1 }),
		).rejects.toThrow("straight on that side");
	});

	it("refuses what leaves no outline, or clicks beside it", async () => {
		await draw("Isosceles Triangle", [100, 100, 300, 200]);
		await tool.run("shape.edit-points", { on: true });
		await tool.run("shape.delete-point", { point: 0 });
		const slide = await savedSlide();
		await expect(tool.run("shape.delete-point", { point: 0 })).rejects.toThrow("at least 2");
		await expect(tool.run("shape.add-point", { x: 600, y: 400 })).rejects.toThrow("outline");
		await expect(tool.run("shape.add-point", { x: 200, y: 100 })).rejects.toThrow("already");
		await expect(tool.run("shape.move-point", { point: 9, x: 1, y: 1 })).rejects.toThrow("point");
		expect(await savedSlide()).toBe(slide);
	});

	it("keeps the shades of a shape with several parts", async () => {
		await draw("Cube", [100, 100, 300, 200]);
		await tool.run("shape.edit-points", { on: true });
		await tool.run("shape.move-point", { point: 0, x: 90, y: 130 });
		const slide = await savedSlide();
		expect(slide).toContain('fill="lightenLess"');
		expect(slide).toContain('fill="darkenLess"');
	});
});

describe("connectors", () => {
	it("stay on the outline of a shape that becomes another or is adjusted", async () => {
		const shape = await draw("Rectangle", [100, 100, 300, 200]);
		const line = await draw("Line", [300, 150, 500, 150]);
		await tool.run("object.select", { objects: [shape] });
		await tool.run("shape.change", { shape: "Isosceles Triangle" });
		expect(named(line)?.ends?.start).toEqual({ x: 250, y: 150 });
		await tool.run("shape.adjust", { handle: 0, x: 300, y: 100 });
		expect(named(line)?.ends?.start).toEqual({ x: 300, y: 150 });
		expect(named(line)?.glue?.start).toBe(shape);
		await tool.run("edit.undo");
		expect(named(line)?.ends?.start).toEqual({ x: 250, y: 150 });
	});

	it("are rerouted once to where the shapes are nearest to each other", async () => {
		const box = await draw("Rectangle", [100, 100, 200, 200]);
		const oval = await draw("Oval", [450, 350, 550, 450]);
		const name = await draw("Connector: Elbow", [100, 150, 550, 400]);
		expect(named(name)?.glue).toEqual({ start: box, end: oval });
		await tool.run("shape.reroute");
		const { start, end } = named(name)?.ends ?? {};
		expect(start?.x).toBeCloseTo(200, 1);
		expect(start?.y).toBeCloseTo(150, 1);
		expect(end?.x).toBeCloseTo(464.64, 1);
		expect(end?.y).toBeCloseTo(364.64, 1);
		const steps = tool.state().history.undo.length;
		await tool.run("shape.reroute");
		expect(tool.state().history.undo).toHaveLength(steps);
	});
});
