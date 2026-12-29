// @vitest-environment node
import { beforeEach, describe, expect, it } from "vitest";
import { createSession } from "../../headless.ts";
import { idOf } from "../../model/copy-objects.ts";
import { currentSlide } from "../../model/document.ts";
import { everyObject } from "../../model/object-selection.ts";
import { boundsOf } from "../../shared/bounds-of.ts";

type Tool = ReturnType<typeof createSession>;
type SlideObject = ReturnType<Tool["state"]>["slides"][number]["objects"][number];
type Frame = Pick<SlideObject, "left" | "top" | "width" | "height">;

let tool: Tool;

const objects = () => tool.state().slides[0]?.objects ?? [];
const names = () => objects().map(({ name }) => name);
const select = (...chosen: string[]) => tool.run("object.select", { objects: chosen });
const isDisabled = (command: string) => tool.state().disabled.includes(command);

function named(name: string): SlideObject {
	const inside = (all: readonly SlideObject[]): SlideObject[] =>
		all.flatMap((object) => [object, ...inside(object.children)]);
	const found = inside(objects()).find((object) => object.name === name);
	if (found === undefined) throw new Error(`The slide has no ${name}`);
	return found;
}

/** Draws a shape in a frame. */
async function draw(shape: string, [left, top, width, height]: readonly number[]): Promise<void> {
	const [x = 0, y = 0] = [left, top];
	await tool.run("shape.draw", {
		shape,
		x,
		y,
		toX: x + (width ?? 0),
		toY: y + (height ?? 0),
	});
}

function expectFrame(actual: Frame, [left, top, width, height]: readonly number[]): void {
	expect(actual.left).toBeCloseTo(left ?? 0, 2);
	expect(actual.top).toBeCloseTo(top ?? 0, 2);
	expect(actual.width).toBeCloseTo(width ?? 0, 2);
	expect(actual.height).toBeCloseTo(height ?? 0, 2);
}

/** A picture of an unturned shape's place: where it is drawn, seen from outside of a group turned about its own centre. */
function placeIn(object: SlideObject, group: SlideObject) {
	const angle = (group.rotation * Math.PI) / 180;
	const centre = { x: group.left + group.width / 2, y: group.top + group.height / 2 };
	const across = object.left + object.width / 2 - centre.x;
	const down = object.top + object.height / 2 - centre.y;
	return [
		centre.x + across * Math.cos(angle) - down * Math.sin(angle) - object.width / 2,
		centre.y + across * Math.sin(angle) + down * Math.cos(angle) - object.height / 2,
		object.width,
		object.height,
	];
}

/** A slide with a Rectangle and an Oval grouped as Group 3, which is selected. */
beforeEach(async () => {
	tool = createSession();
	await tool.run("file.new");
	await tool.run("slide.new", { layout: "Blank" });
	await tool.run("slide.select", { slide: 1 });
	await tool.run("slide.delete");
	await draw("Rectangle", [100, 100, 100, 100]);
	await draw("Oval", [250, 100, 100, 100]);
	await select("Rectangle 1", "Oval 2");
	await tool.run("arrange.group");
});

describe("arrange.group", () => {
	it("takes the frontmost object's place in the drawing order, and is kept in the file", async () => {
		await draw("Diamond", [400, 300, 50, 50]);
		await draw("Heart", [500, 300, 50, 50]);
		await select("Group 3", "Diamond 4");
		await tool.run("arrange.group");
		expect(names()).toEqual(["Group 6", "Heart 5"]);
		expectFrame(named("Group 6"), [100, 100, 350, 250]);
		expect(named("Group 6").children.map(({ name }) => name)).toEqual(["Group 3", "Diamond 4"]);
		const before = objects();
		await tool.open([await tool.save()]);
		expect(objects()).toEqual(before);
	});

	it("bounds turned objects as they are drawn", async () => {
		await tool.run("arrange.ungroup");
		await select("Rectangle 1");
		await tool.run("object.rotate-step", { direction: "right" });
		const bounds = boundsOf(named("Rectangle 1"));
		await select("Rectangle 1", "Oval 2");
		await tool.run("arrange.group");
		expectFrame(named("Group 3"), [bounds.left, bounds.top, 350 - bounds.left, bounds.height]);
	});

	it("is disabled for one object, and for objects that no one group holds", async () => {
		expect(isDisabled("arrange.group")).toBe(true);
		await draw("Heart", [500, 300, 50, 50]);
		await select("Oval 2", "Heart 4");
		expect(isDisabled("arrange.group")).toBe(true);
		await select("Rectangle 1", "Oval 2");
		expect(isDisabled("arrange.group")).toBe(false);
	});
});

describe("a group's frame", () => {
	it("follows an object that moves inside it", async () => {
		await select("Oval 2");
		await tool.run("object.nudge", { direction: "right" });
		await tool.run("object.nudge", { direction: "down" });
		expectFrame(named("Oval 2"), [256, 106, 100, 100]);
		expectFrame(named("Rectangle 1"), [100, 100, 100, 100]);
		expectFrame(named("Group 3"), [100, 100, 256, 106]);
	});

	it("leaves the other objects where they are drawn in a turned, flipped and stretched group", async () => {
		await tool.run("object.resize", { handle: "right", toX: 600, toY: 150 });
		await tool.run("arrange.flip-horizontal");
		await tool.run("object.rotate-step", { direction: "right" });
		const rectangle = placeIn(named("Rectangle 1"), named("Group 3"));
		const width = named("Group 3").width;
		await select("Oval 2");
		await tool.run("object.resize-key", { direction: "up" });
		expectFrame(placedFrame("Rectangle 1"), rectangle);
		expectFrame(named("Group 3"), [
			named("Group 3").left,
			named("Oval 2").top,
			width,
			named("Oval 2").height,
		]);
	});

	it("follows through the groups around it", async () => {
		await draw("Heart", [500, 300, 50, 50]);
		await select("Group 3", "Heart 4");
		await tool.run("arrange.group");
		await select("Rectangle 1");
		await tool.run("object.nudge", { direction: "left" });
		expectFrame(named("Group 3"), [94, 100, 256, 100]);
		expectFrame(named("Group 5"), [94, 100, 456, 250]);
	});

	/** Where an object of Group 3 is drawn on the slide. */
	function placedFrame(name: string): Frame {
		const [left = 0, top = 0, width = 0, height = 0] = placeIn(named(name), named("Group 3"));
		return { left, top, width, height };
	}
});

describe("arrange.ungroup", () => {
	it("leaves objects where a turned, flipped and stretched group drew them", async () => {
		await select("Oval 2");
		await tool.run("object.rotate-step", { direction: "right" });
		await select("Group 3");
		await tool.run("object.resize", { handle: "bottom", toX: 200, toY: 300 });
		await tool.run("arrange.flip-horizontal");
		await tool.run("object.rotate-step", { direction: "left" });
		const [oval, group] = [named("Oval 2"), named("Group 3")];
		const place = placeIn(oval, group);
		await tool.run("arrange.ungroup");
		expect(names()).toEqual(["Rectangle 1", "Oval 2"]);
		expectFrame(named("Oval 2"), place);
		expect(named("Oval 2").rotation).toBeCloseTo((oval.rotation + group.rotation) % 360, 2);
		expect(named("Oval 2").flipH).toBe(true);
	});

	it("breaks up one level of groups, and keeps the other objects selected", async () => {
		await draw("Heart", [500, 300, 50, 50]);
		await select("Group 3", "Heart 4");
		await tool.run("arrange.group");
		await draw("Diamond", [600, 300, 50, 50]);
		await select("Group 5", "Diamond 6");
		await tool.run("arrange.ungroup");
		expect(names()).toEqual(["Group 3", "Heart 4", "Diamond 6"]);
		expect(tool.state().selection.objects).toEqual(["Group 3", "Heart 4", "Diamond 6"]);
		expectFrame(named("Oval 2"), [250, 100, 100, 100]);
	});

	it("breaks up a group inside another where it is", async () => {
		await draw("Heart", [500, 300, 50, 50]);
		await select("Group 3", "Heart 4");
		await tool.run("arrange.group");
		await select("Group 3");
		await tool.run("arrange.ungroup");
		expect(named("Group 5").children.map(({ name }) => name)).toEqual([
			"Rectangle 1",
			"Oval 2",
			"Heart 4",
		]);
		expectFrame(named("Group 5"), [100, 100, 450, 250]);
	});
});

describe("arrange.regroup", () => {
	it("is over once the objects are grouped again", async () => {
		await tool.run("arrange.ungroup");
		await select("Oval 2");
		await tool.run("arrange.regroup");
		expect(names()).toEqual(["Group 3"]);
		expect(tool.state().selection.objects).toEqual(["Group 3"]);
		await select("Oval 2");
		expect(isDisabled("arrange.regroup")).toBe(true);
	});

	it("takes the group an object last belonged to", async () => {
		await tool.run("arrange.ungroup");
		await draw("Heart", [500, 300, 50, 50]);
		await select("Oval 2", "Heart 3");
		await tool.run("arrange.group");
		await tool.run("arrange.ungroup");
		await select("Oval 2");
		await tool.run("arrange.regroup");
		expect(names()).toEqual(["Rectangle 1", "Group 4"]);
		expect(named("Group 4").children.map(({ name }) => name)).toEqual(["Oval 2", "Heart 3"]);
	});

	it("groups again each of several groups that were broken up", async () => {
		await draw("Heart", [500, 300, 50, 50]);
		await draw("Diamond", [600, 300, 50, 50]);
		await select("Heart 4", "Diamond 5");
		await tool.run("arrange.group");
		await select("Group 3", "Group 6");
		await tool.run("arrange.ungroup");
		await tool.run("arrange.regroup");
		expect(names()).toEqual(["Group 3", "Group 6"]);
		expect(tool.state().selection.objects).toEqual(["Group 3", "Group 6"]);
	});

	it("gives the group an id of its own where a new object took its old one", async () => {
		await tool.run("arrange.ungroup");
		await draw("Heart", [500, 300, 50, 50]);
		await select("Oval 2");
		await tool.run("arrange.regroup");
		const ids = everyObject(currentSlide()?.objects ?? []).map(idOf);
		expect(new Set(ids).size).toBe(4);
	});

	it("is forgotten with the presentation", async () => {
		await tool.run("arrange.ungroup");
		await tool.open([await tool.save()]);
		await select("Oval 2");
		expect(isDisabled("arrange.regroup")).toBe(true);
	});
});
