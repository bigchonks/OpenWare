// @vitest-environment node
import { beforeEach, expect, it } from "vitest";
import { createSession } from "../../headless.ts";

let session: ReturnType<typeof createSession>;

const objects = () => session.state().slides[0]?.objects ?? [];
const paneNames = () => session.state().selectionPane.map(({ name }) => name);

/** Starts a presentation whose first slide holds two shapes, grouped as Group 5, in front of its placeholders. */
beforeEach(async () => {
	session = createSession();
	await session.run("file.new");
	const names = [
		await session.run("shape.draw", { shape: "Rectangle", x: 0, y: 0 }),
		await session.run("shape.draw", { shape: "Oval", x: 200, y: 0 }),
	];
	await session.run("object.select", { objects: names });
	await session.run("arrange.group");
	await session.run("arrange.selection-pane", { on: true });
});

/** The names that the pane lists: the group, then what it holds, then the placeholders. */
function listed() {
	const [group = "", oval = "", rectangle = "", ...others] = paneNames();
	return { group, oval, rectangle, others };
}

it("shows an object of a hidden group by showing the group with it", async () => {
	const { group, oval } = listed();
	await session.run("object.visible", { object: group });
	expect(objects().at(-1)?.hidden).toBe(true);
	await session.run("object.visible", { object: oval });
	expect(objects().at(-1)?.hidden).toBe(false);
	await session.run("edit.undo");
	expect(objects().at(-1)?.hidden).toBe(true);
});

it("moves an object only within its group", async () => {
	const { group, oval, rectangle, others } = listed();
	await session.run("object.reorder", { object: rectangle, to: 1 });
	expect(paneNames()).toEqual([group, rectangle, oval, ...others]);
	await expect(session.run("object.reorder", { object: rectangle, to: 3 })).rejects.toThrow();
	await session.run("object.reorder", { object: group, to: others.length + 1 });
	expect(paneNames()).toEqual([...others, group, rectangle, oval]);
});

it("keeps a renamed object selected and answers a bad name with a problem", async () => {
	const { group, oval } = listed();
	await session.run("object.rename", { object: group, name: "  Pair\n" });
	expect(session.state().selection.objects).toEqual(["Pair"]);
	const before = paneNames();
	for (const name of ["", " \t ", oval, 7, undefined]) {
		await expect(session.run("object.rename", { object: "Pair", name })).rejects.toThrow();
	}
	expect(paneNames()).toEqual(before);
});

it("ends the editing of text that it hides", async () => {
	const { rectangle, group } = listed();
	await session.run("text.edit", { object: rectangle });
	await session.run("object.visible", { object: group, on: false });
	expect(session.state().selection.editing).toBeNull();
	expect(session.state().selection.objects).toEqual([rectangle]);
});

it("lists nothing while the pane is closed", async () => {
	await session.run("arrange.selection-pane");
	expect(session.state().taskPane).toBeNull();
	expect(paneNames()).toEqual([]);
});
