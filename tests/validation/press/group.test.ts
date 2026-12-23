import { expect, test } from "vitest";
import {
	expectFrame,
	objectNamed,
	objectNames,
	openFile,
	random,
	saveDocx,
	selectObjects,
} from "./support.ts";
import {
	arranged,
	bounds,
	centre,
	expectDisabled,
	moved,
	PAGE,
	right,
	stateFrame,
} from "./support-arrange.ts";

const PAIR = ["Rectangle 1", "Oval 2"];

/** A document like shapes.docx with Rectangle 1 and Oval 2 grouped as Group 4, which is selected. */
async function grouped(id: string) {
	const values = random(id);
	const drawing = arranged(values);
	const tool = await openFile(drawing.file);
	await selectObjects(tool, ...PAIR);
	await tool.run("arrange.group");
	const [box, oval] = [drawing.frame("Rectangle 1"), drawing.frame("Oval 2")];
	return { values, tool, drawing, box, oval };
}

test("press.group.group", async () => {
	const { tool, drawing, box, oval } = await grouped("press.group.group");
	// The group takes the place of the frontmost of the two.
	const pair = drawing.order.filter((name) => PAIR.includes(name));
	const order = drawing.order
		.filter((name) => name !== pair[0])
		.map((name) => (name === pair[1] ? "Group 4" : name));
	expect(objectNames(tool)).toEqual(order);
	expect(tool.state().selection.objects).toEqual(["Group 4"]);
	expect(objectNamed(tool, "Group 4").kind).toBe("group");
	expectFrame(objectNamed(tool, "Group 4"), bounds(box, oval));
	const docx = await saveDocx(tool);
	expect(docx.objects.map((object) => object.name).sort()).toEqual(["Group 4", "Text Box 3"]);
	const group = objectNamed(docx, "Group 4");
	expect([group.xml.name, group.graphic.name]).toEqual(["wp:anchor", "wpg:wgp"]);
	expect(group.children.map((child) => child.name)).toEqual(pair);
});

test("press.group.ungroup", async () => {
	const { tool, box, oval } = await grouped("press.group.ungroup");
	await tool.run("arrange.ungroup");
	expect(objectNames(tool).sort()).toEqual(["Oval 2", "Rectangle 1", "Text Box 3"]);
	expect(tool.state().objects.map((object) => object.kind)).not.toContain("group");
	expect([...tool.state().selection.objects].sort()).toEqual(["Oval 2", "Rectangle 1"]);
	expectFrame(objectNamed(tool, "Rectangle 1"), box);
	expectFrame(objectNamed(tool, "Oval 2"), oval);
	const docx = await saveDocx(tool);
	for (const name of PAIR) {
		const saved = docx.objects.find((object) => object.name === name);
		expect(saved?.xml.name, `${name}'s drawing`).toBe("wp:anchor");
		expect(saved?.anchor.paragraph).toBe(1);
	}
});

test("press.group.regroup", async () => {
	const { tool, box, oval } = await grouped("press.group.regroup");
	await tool.run("arrange.ungroup");
	await selectObjects(tool, "Rectangle 1");
	await tool.run("object.nudge", { direction: "right" });
	await tool.run("arrange.regroup");
	expect(objectNames(tool).sort()).toEqual(["Group 4", "Text Box 3"]);
	const group = objectNamed(tool, "Group 4");
	expect(group.children.map((child) => child.name).sort()).toEqual(["Oval 2", "Rectangle 1"]);
	expectFrame(group, bounds(moved(box, 9, 0), oval));
	expectFrame(objectNamed(tool, "Rectangle 1"), moved(box, 9, 0));
	expectFrame(objectNamed(tool, "Oval 2"), oval);
});

test("press.group.inside", async () => {
	const { tool, box, oval } = await grouped("press.group.inside");
	await selectObjects(tool, "Oval 2");
	await tool.run("object.nudge", { direction: "right" });
	const group = objectNamed(tool, "Group 4");
	expect(group.children.map((child) => child.name)).toContain("Oval 2");
	expectFrame(group, bounds(box, moved(oval, 9, 0)));
	expectFrame(objectNamed(tool, "Oval 2"), moved(oval, 9, 0));
	expectFrame(objectNamed(tool, "Rectangle 1"), box);
});

test("press.group.resize", async () => {
	const { values, tool, box, oval } = await grouped("press.group.resize");
	const group = bounds(box, oval);
	const end = values.pick([
		values.int(Math.ceil(group.left + group.width / 2), Math.floor(right(group) - 20)),
		values.int(Math.ceil(right(group) + 20), Math.floor(PAGE.width - 5)),
	]);
	const scale = (end - group.left) / group.width;
	const scaled = (frame: typeof box) => ({
		...frame,
		left: group.left + (frame.left - group.left) * scale,
		width: frame.width * scale,
	});
	await tool.run("object.resize", { handle: "right", toX: end, toY: centre(group).y });
	expectFrame(stateFrame(tool, "Group 4"), scaled(group));
	expectFrame(stateFrame(tool, "Rectangle 1"), scaled(box));
	expectFrame(stateFrame(tool, "Oval 2"), scaled(oval));
});

test("press.group.disabled", async () => {
	const tool = await openFile(arranged(random("press.group.disabled")).file);
	await selectObjects(tool, "Rectangle 1");
	await tool.run("arrange.wrap", { style: "in-line" });
	for (const names of [PAIR, ["Oval 2"]]) {
		await selectObjects(tool, ...names);
		expectDisabled(tool, "arrange.group", "arrange.ungroup", "arrange.regroup");
	}
});
