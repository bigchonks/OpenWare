import { expect, test } from "vitest";
import {
	currentSlide,
	expectFrame,
	makeDeck,
	objectNamed,
	objectNames,
	openFile,
	openFixture,
	random,
	type Slides,
	savePptx,
	selectObjects,
} from "./support.ts";
import {
	bounds,
	centre,
	clearFrame,
	drawPair,
	frameOf,
	moved,
	SLIDE,
	shapesOf,
} from "./support-arrange.ts";

const GROUPING = ["arrange.group", "arrange.ungroup", "arrange.regroup"];

/** blank.pptx with a Rectangle and an Oval drawn side by side at places drawn from `id`'s values and grouped as Group 3. */
async function grouped(id: string) {
	const values = random(id);
	const tool = await openFixture("blank.pptx");
	const [rectangle, oval] = await drawPair(tool, values);
	const frames = [frameOf(tool, rectangle), frameOf(tool, oval)] as const;
	await tool.run("object.select", { objects: [rectangle, oval] });
	await tool.run("arrange.group");
	return { values, tool, rectangle, oval, frames };
}

/** The names of the group named `name`'s objects, back to front. */
function childrenOf(tool: Slides, name: string): string[] {
	return objectNamed(tool, name).children.map((child) => child.name);
}

test("slides.group.group", async () => {
	const { tool, rectangle, oval, frames } = await grouped("slides.group.group");
	expect(objectNames(currentSlide(tool))).toEqual(["Group 3"]);
	expect(objectNamed(tool, "Group 3").kind).toBe("group");
	expect(tool.state().selection.objects).toEqual(["Group 3"]);
	expectFrame(objectNamed(tool, "Group 3"), bounds(frames));
	const saved = (await savePptx(tool)).slides[0];
	expect(saved?.shapes.map((shape) => [shape.element, shape.name])).toEqual([
		["p:grpSp", "Group 3"],
	]);
	expect(saved?.shapes[0]?.children.map((shape) => shape.name)).toEqual([rectangle, oval]);
});

test("slides.group.ungroup", async () => {
	const { tool, rectangle, oval, frames } = await grouped("slides.group.ungroup");
	await tool.run("arrange.ungroup");
	expect(objectNames(currentSlide(tool))).toEqual([rectangle, oval]);
	expect(currentSlide(tool).objects.map((object) => object.kind)).not.toContain("group");
	expect(tool.state().selection.objects).toEqual([rectangle, oval]);
	expectFrame(objectNamed(tool, rectangle), frames[0]);
	expectFrame(objectNamed(tool, oval), frames[1]);
});

test("slides.group.regroup", async () => {
	const { tool, rectangle, oval, frames } = await grouped("slides.group.regroup");
	await tool.run("arrange.ungroup");
	await tool.run("object.select", { objects: [rectangle] });
	await tool.run("object.nudge", { direction: "right" });
	await tool.run("arrange.regroup");
	expect(objectNames(currentSlide(tool))).toEqual(["Group 3"]);
	expect(childrenOf(tool, "Group 3")).toEqual([rectangle, oval]);
	const nudged = moved(frames[0], 6, 0);
	expectFrame(objectNamed(tool, rectangle), nudged);
	expectFrame(objectNamed(tool, "Group 3"), bounds([nudged, frames[1]]));
});

test("slides.group.inside", async () => {
	const { values, tool, rectangle, oval } = await grouped("slides.group.inside");
	const accent = values.int(2, 6);
	await tool.run("object.select", { objects: [oval] });
	await tool.run("shape.fill", { colour: `Accent ${accent}` });
	expect(objectNamed(tool, oval).fill.colour?.theme).toBe(`Accent ${accent}`);
	expect(objectNamed(tool, rectangle).fill.colour?.theme).toBe("Accent 1");
	expect(objectNames(currentSlide(tool))).toEqual(["Group 3"]);
	expect(childrenOf(tool, "Group 3")).toEqual([rectangle, oval]);
});

test("slides.group.resize", async () => {
	const { values, tool, rectangle, oval, frames } = await grouped("slides.group.resize");
	const group = bounds(frames);
	// The right handle moves only the right edge, which ends clear of the slide's guides.
	const wider = clearFrame(
		[SLIDE],
		() => ({
			...group,
			width: values.pick([
				values.int(Math.round(group.width * 0.5), Math.round(group.width * 0.9)),
				values.int(Math.round(group.width * 1.1), Math.round(group.width * 2)),
			]),
		}),
		["x"],
	);
	const scale = wider.width / group.width;
	await tool.run("object.resize", {
		handle: "right",
		toX: wider.left + wider.width,
		toY: centre(group).y,
	});
	expectFrame(objectNamed(tool, "Group 3"), wider);
	[rectangle, oval].forEach((name, index) => {
		const before = frames[index] ?? group;
		expectFrame(objectNamed(tool, name), {
			...before,
			left: group.left + (before.left - group.left) * scale,
			width: before.width * scale,
		});
	});
});

test("slides.group.disabled", async () => {
	const deck = makeDeck(random("slides.group.disabled"));
	const [box] = shapesOf(deck, 1);
	if (box === undefined) throw new Error("The deck has a shape");
	const tool = await openFile(deck.file);
	await selectObjects(tool, 3, "Title 1", box.name);
	expect(tool.state().disabled).toContain("arrange.group");
	await tool.run("object.select", { objects: [box.name] });
	expect(tool.state().disabled).toEqual(expect.arrayContaining(GROUPING));
});
