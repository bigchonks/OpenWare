import { expect, test } from "vitest";
import {
	allObjects,
	objectNamed,
	objectNames,
	openFile,
	type Press,
	problemAfter,
	random,
	saveDocx,
	selectObjects,
	word,
} from "./support.ts";
import { arranged, expectDisabled, savedOrder } from "./support-arrange.ts";

const listed = (tool: Press) =>
	tool.state().selectionPane.map(({ name, depth }) => ({ name, depth }));
const flat = (names: readonly string[]) => names.map((name) => ({ name, depth: 0 }));

/** A document like shapes.docx with the Selection pane open, and its objects' names from the top of the list. */
async function paneOpen(id: string) {
	const values = random(id);
	const drawing = arranged(values);
	const tool = await openFile(drawing.file);
	await tool.run("arrange.selection-pane", { on: true });
	return { values, tool, list: [...drawing.order].reverse() };
}

test("press.selection-pane.list", async () => {
	const drawing = arranged(random("press.selection-pane.list"));
	const tool = await openFile(drawing.file);
	await selectObjects(tool, "Oval 2");
	await tool.run("arrange.selection-pane");
	expect(tool.state().taskPane).toBe("Selection");
	expect(listed(tool)).toEqual(flat([...drawing.order].reverse()));
	expect(tool.state().selection.objects).toEqual(["Oval 2"]);
	await tool.run("arrange.selection-pane");
	expect(tool.state().taskPane).toBeNull();
	await tool.run("view.draft");
	expectDisabled(tool, "arrange.selection-pane");
});

test("press.selection-pane.rename", async () => {
	const { values, tool, list } = await paneOpen("press.selection-pane.rename");
	const [object = "", other = ""] = values.shuffle(list);
	const name = word(values);
	const renamed = flat(list.map((each) => (each === object ? name : each)));
	const rename = (to: string) => () => tool.run("object.rename", { object: name, name: to });
	await tool.run("object.rename", { object, name });
	expect(listed(tool)).toEqual(renamed);
	expect((await saveDocx(tool)).objects.map((each) => each.name)).toContain(name);
	const taken = `There is already an object named ${other}.`;
	expect(await problemAfter(tool, rename(other))).toBe(taken);
	expect(listed(tool)).toEqual(renamed);
	expect(await problemAfter(tool, rename(""))).toBe("Type a name.");
	expect(listed(tool)).toEqual(renamed);
});

test("press.selection-pane.hide", async () => {
	const { values, tool, list } = await paneOpen("press.selection-pane.hide");
	const object = values.pick(list);
	const hidden = () => list.filter((name) => objectNamed(tool, name).hidden);
	await tool.run("object.visible", { object, on: false });
	const saved = (await saveDocx(tool)).objects;
	expect(saved.filter((each) => each.hidden).map((each) => each.name)).toEqual([object]);
	expect(hidden()).toEqual([object]);
	expect(listed(tool)).toEqual(flat(list));
	await tool.run("object.hide-all");
	expect(hidden()).toEqual(list);
	await tool.run("object.show-all");
	expect(hidden()).toEqual([]);
});

test("press.selection-pane.reorder", async () => {
	const { tool, list } = await paneOpen("press.selection-pane.reorder");
	const [top = "", middle = "", low = ""] = list;
	await tool.run("object.reorder", { object: low, to: 1 });
	expect(listed(tool)).toEqual(flat([low, top, middle]));
	expect(objectNames(tool)).toEqual([middle, top, low]);
	expect(savedOrder(await saveDocx(tool)).at(-1)).toBe(low);
});

test("press.selection-pane.groups-in-line", async () => {
	const drawing = arranged(random("press.selection-pane.groups-in-line"));
	const held = [...drawing.order].reverse().filter((name) => name !== "Rectangle 1");
	const tool = await openFile(drawing.file);
	await selectObjects(tool, "Rectangle 1");
	await tool.run("arrange.wrap", { style: "in-line" });
	await selectObjects(tool, ...held);
	await tool.run("arrange.group");
	await tool.run("arrange.selection-pane", { on: true });
	expect(listed(tool)).toEqual([
		{ name: "Group 4", depth: 0 },
		...held.map((name) => ({ name, depth: 1 })),
		{ name: "Rectangle 1", depth: 0 },
	]);
	await tool.run("object.visible", { object: "Group 4", on: false });
	const hide = () => tool.run("object.visible", { object: "Rectangle 1", on: false });
	expect(await problemAfter(tool, hide)).toBe(
		"Rectangle 1 is in line with text and cannot be hidden.",
	);
	for (const name of ["Group 4", ...held]) {
		expect(objectNamed(tool, name).hidden, `${name} is hidden`).toBe(true);
	}
	expect(objectNamed(tool, "Rectangle 1").hidden).toBe(false);
	const saved = allObjects((await saveDocx(tool)).objects);
	expect(saved.find((each) => each.name === "Group 4")?.hidden, "saved hidden").toBe(true);
});
