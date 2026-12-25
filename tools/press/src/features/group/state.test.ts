import { strFromU8, strToU8, unzipSync } from "fflate";
import { beforeEach, expect, test } from "vitest";
import { createSession } from "../../headless.ts";
import { selectedObjects } from "../../model/selected-objects.ts";
import { drawingLayout } from "../../model/shown-layout.ts";

type Session = Awaited<ReturnType<typeof createSession>>;
type ObjectState = ReturnType<Session["state"]>["objects"][number];

let session: Session;

const [ONE, TWO, THREE] = ["Rectangle 1", "Rectangle 2", "Rectangle 3"] as const;

const run = (command: string, args = {}) => session.run(command, args);
const select = (...objects: string[]) => run("object.select", { objects });
const names = () => session.state().objects.map(({ name }) => name);
const isDisabled = (command: string) => session.state().disabled.includes(command);

function everyObject(objects: readonly ObjectState[]): ObjectState[] {
	return objects.flatMap((object) => [object, ...everyObject(object.children)]);
}

function named(name: string): ObjectState {
	const found = everyObject(session.state().objects).find((object) => object.name === name);
	if (found === undefined) throw new Error(`There is no ${name}`);
	return found;
}

/** Where the selected objects are drawn, turned and mirrored with the groups around them. */
function drawnFrames() {
	return selectedObjects(drawingLayout()).map(({ left, top, rotation, drawing }) => {
		const { width, height } = drawing;
		return { left, top, width, height, rotation };
	});
}

function expectFrames(actual: ReturnType<typeof drawnFrames>, expected: typeof actual): void {
	expect(actual).toHaveLength(expected.length);
	for (const [at, frame] of expected.entries()) {
		for (const key of ["left", "top", "width", "height", "rotation"] as const) {
			expect(actual[at]?.[key], `${key} of object ${at + 1}`).toBeCloseTo(frame[key], 1);
		}
	}
}

async function reopen(): Promise<void> {
	await session.open([await session.save()]);
}

async function savedXml(): Promise<string> {
	const files = unzipSync((await session.save()).bytes);
	return strFromU8(files["word/document.xml"] ?? new Uint8Array());
}

beforeEach(async () => {
	session = await createSession();
	for (const [x, y] of [
		[100, 200],
		[250, 220],
		[400, 300],
	] as const) {
		await run("shape.draw", { shape: "Rectangle", x, y, toX: x + 100, toY: y + 50 });
	}
});

test("Grouping, ungrouping and grouping again are each a step of Undo", async () => {
	await select(ONE, TWO);
	await run("arrange.group");
	expect(names()).toEqual(["Group 4", THREE]);
	expect(named("Group 4")).toMatchObject({ left: 100, top: 200, width: 250, height: 70 });
	await run("arrange.ungroup");
	expect(names()).toEqual([ONE, TWO, THREE]);
	expect(session.state().selection.objects).toEqual([ONE, TWO]);
	await run("arrange.regroup");
	expect(names()).toEqual(["Group 4", THREE]);
	expect(session.state().undo.slice(0, 3)).toEqual(["Regroup", "Ungroup", "Group"]);
	for (let steps = 0; steps < 3; steps += 1) await run("edit.undo");
	expect(names()).toEqual([ONE, TWO, THREE]);
});

test("Objects that leave a group stand between those behind and in front of it", async () => {
	await select(ONE, THREE);
	await run("arrange.send-to-back");
	await select(TWO);
	await run("arrange.send-to-back");
	expect(names()).toEqual([TWO, ONE, THREE]);
	await select(TWO, ONE);
	await run("arrange.group");
	await run("arrange.ungroup");
	expect(names()).toEqual([TWO, ONE, THREE]);
	const heights = [...(await savedXml()).matchAll(/relativeHeight="(\d+)"/g)].map(([, at]) => at);
	expect(new Set(heights).size).toBe(3);
});

test("What a turned and mirrored group holds stays where it is drawn once it is ungrouped", async () => {
	await select(ONE);
	await run("object.size", { rotation: 20 });
	await select(ONE, TWO);
	await run("arrange.group");
	await run("arrange.flip-horizontal");
	await run("object.size", { rotation: 30 });
	await select(ONE, TWO);
	const before = drawnFrames();
	await select("Group 4");
	await run("arrange.ungroup");
	expectFrames(drawnFrames(), before);
	expect(named(ONE)).toMatchObject({ flipH: true, flipV: false });
});

test("An object moves as it is seen to inside a turned and mirrored group, and the others stay", async () => {
	await select(ONE, TWO);
	await run("arrange.group");
	await run("arrange.flip-vertical");
	await run("object.size", { rotation: 90 });
	await select(ONE, TWO);
	const [one, two] = drawnFrames();
	if (one === undefined || two === undefined) throw new Error("Two objects are selected");
	await select(TWO);
	await run("object.nudge", { direction: "right" });
	await run("object.nudge", { direction: "down" });
	await select(ONE, TWO);
	expectFrames(drawnFrames(), [one, { ...two, left: two.left + 9, top: two.top + 9 }]);
});

test("A group can hold another one, which is broken up inside it", async () => {
	await select(ONE, TWO);
	await run("arrange.group");
	await select("Group 4", THREE);
	await run("arrange.group");
	expect(names()).toEqual(["Group 5"]);
	await run("object.size", { width: 800 });
	await reopen();
	await select("Group 4");
	await run("object.size", { rotation: 90 });
	await select(ONE, TWO, THREE);
	const before = drawnFrames();
	await select("Group 4");
	await run("arrange.ungroup");
	expect(named("Group 5").children.map(({ name }) => name)).toEqual([ONE, TWO, THREE]);
	await select(ONE, TWO, THREE);
	expectFrames(drawnFrames(), before);
});

test("A grouped object is dragged and resized alone, and its group goes on enclosing it", async () => {
	await select(ONE, TWO);
	await run("arrange.group");
	await select(TWO);
	await run("object.drag", { page: 1, x: 300, y: 240, toX: 310, toY: 260, alt: true });
	expect(session.state().selection.objects).toEqual([TWO]);
	expect(named("Group 4")).toMatchObject({ left: 100, top: 200, width: 260, height: 90 });
	await run("object.resize", { handle: "top-left", toX: 60, toY: 190 });
	expect(named(TWO)).toMatchObject({ left: 60, top: 190, width: 300, height: 100 });
	expect(named(ONE)).toMatchObject({ left: 100, top: 200, width: 100, height: 50 });
	expect(named("Group 4")).toMatchObject({ left: 60, top: 190, width: 300, height: 100 });
});

test("A group shrinks as an object in it is deleted, and goes with the last one", async () => {
	await select(ONE, TWO);
	await run("arrange.group");
	await select(ONE);
	await run("text.delete");
	expect(named("Group 4")).toMatchObject({ left: 250, top: 220, width: 100, height: 50 });
	await select(TWO);
	await run("text.delete");
	expect(names()).toEqual([THREE]);
});

test("Objects keep their text, links and names in a group and out of it again", async () => {
	await run("shape.draw", { shape: "Text Box", x: 100, y: 400, toX: 200, toY: 440 });
	await run("text.place", { in: { object: "Text Box 4" }, paragraph: 1, offset: 0 });
	await run("text.type", { text: "Note" });
	await select(ONE, "Text Box 4");
	await run("arrange.group");
	await reopen();
	const texts = () => session.state().texts.flatMap(({ in: where, blocks }) => [[where, blocks]]);
	const grouped = texts();
	expect(JSON.stringify(grouped)).toContain('"text":"Note"');
	await select("Group 5");
	await run("arrange.ungroup");
	await reopen();
	expect(texts()).toEqual(grouped);
	expect(named("Text Box 4")).toMatchObject({ kind: "text-box", left: 100, top: 400 });
	expect(await savedXml()).not.toContain("wpg:");
});

test("A picture goes into a group and out of it again with its image", async () => {
	const svg = '<svg width="80" height="40"/>';
	const files = [{ name: "logo.svg", bytes: new Uint8Array(strToU8(svg)) }];
	await run("insert.pictures", { files });
	await run("arrange.wrap", { style: "square" });
	await select(ONE, "Picture 4");
	const before = drawnFrames();
	await run("arrange.group");
	await reopen();
	const { children } = named("Group 5");
	expect(children.map(({ kind }) => kind).sort()).toEqual(["picture", "shape"]);
	await select(ONE, "Picture 4");
	expectFrames(drawnFrames(), before);
	await select("Group 5");
	await run("arrange.ungroup");
	await reopen();
	await select(ONE, "Picture 4");
	expectFrames(drawnFrames(), before);
	expect(named("Picture 4").kind).toBe("picture");
});

test("A group behind the text has its objects behind it too, with its wrapping", async () => {
	await select(ONE, TWO);
	await run("arrange.group");
	await run("arrange.wrap", { style: "tight" });
	await run("arrange.ungroup");
	expect([named(ONE).wrapping, named(TWO).wrapping]).toEqual(["tight", "tight"]);
	await run("arrange.wrap", { style: "behind" });
	await run("arrange.regroup");
	expect(named("Group 4").wrapping).toBe("behind");
});

test("Objects of two texts do not group, nor do those of a document closed since group again", async () => {
	await run("header.edit");
	await run("shape.draw", { shape: "Rectangle", x: 100, y: 40, toX: 150, toY: 60 });
	await run("header.close");
	await select(ONE, "Rectangle 4");
	expect(isDisabled("arrange.group")).toBe(true);
	await select(ONE, TWO);
	await run("arrange.group");
	await run("arrange.ungroup");
	expect(isDisabled("arrange.regroup")).toBe(false);
	await reopen();
	await select(ONE, TWO);
	expect(isDisabled("arrange.regroup")).toBe(true);
});
