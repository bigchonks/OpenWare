import { strFromU8, unzipSync } from "fflate";
import { beforeEach, expect, test } from "vitest";
import { createSession } from "../../headless.ts";
import { type PaneItem, paneItems } from "./state.ts";

type Session = Awaited<ReturnType<typeof createSession>>;

let session: Session;

const run = (command: string, args = {}) => session.run(command, args);
const select = (...objects: string[]) => run("object.select", { objects });
const listed = () => session.state().selectionPane.map(({ name, depth }) => `${depth} ${name}`);
const hidden = () =>
	paneItems()
		.filter(({ isHidden }: PaneItem) => isHidden)
		.map(({ name }) => name);
const isDisabled = (command: string) => session.state().disabled.includes(command);

async function savedXml(): Promise<string> {
	const files = unzipSync((await session.save()).bytes);
	return strFromU8(files["word/document.xml"] ?? new Uint8Array());
}

/** Three rectangles, the first two in a group behind the third. */
async function makeGroup(): Promise<void> {
	await select("Rectangle 1", "Rectangle 2");
	await run("arrange.group");
}

beforeEach(async () => {
	session = await createSession();
	for (const x of [80, 200, 320]) {
		await run("shape.draw", { shape: "Rectangle", x, y: 200, toX: x + 80, toY: 260 });
	}
	await run("arrange.selection-pane", { on: true });
});

test("The list goes with the page of the cursor", async () => {
	expect(listed()).toEqual(["0 Rectangle 3", "0 Rectangle 2", "0 Rectangle 1"]);
	await run("text.place", { paragraph: 1 });
	await run("insert.blank-page");
	await run("text.place", { paragraph: session.state().body.length });
	expect(session.state().selection.page).toBeGreaterThan(1);
	await select("Rectangle 1");
	const page = session.state().objects.find(({ name }) => name === "Rectangle 1")?.page;
	expect(session.state().selection.page).toBe(page);
	expect(listed()).toHaveLength(3);
});

test("The pane is away in Draft view and comes back after it", async () => {
	await run("view.draft");
	expect(session.state()).toMatchObject({ taskPane: null, selectionPane: [] });
	for (const command of ["arrange.selection-pane", "object.hide-all", "object.reorder"]) {
		expect(isDisabled(command)).toBe(true);
	}
	await run("view.print-layout");
	expect(session.state().taskPane).toBe("Selection");
});

test("An object of a group moves within it, and shows the group again", async () => {
	await makeGroup();
	expect(listed()).toEqual(["0 Rectangle 3", "0 Group 4", "1 Rectangle 2", "1 Rectangle 1"]);
	await run("object.reorder", { object: "Rectangle 1", to: 1 });
	expect(listed()).toEqual(["0 Rectangle 3", "0 Group 4", "1 Rectangle 1", "1 Rectangle 2"]);
	await session.open([await session.save()]);
	expect(listed()).toEqual(["0 Rectangle 3", "0 Group 4", "1 Rectangle 1", "1 Rectangle 2"]);

	await run("object.visible", { object: "Group 4" });
	expect(hidden()).toEqual(["Group 4", "Rectangle 1", "Rectangle 2"]);
	await run("object.visible", { object: "Rectangle 1" });
	expect(hidden()).toEqual(["Rectangle 2"]);
	await run("edit.undo");
	expect(hidden()).toHaveLength(3);
});

test("An object stops at the edge of its own side of the text", async () => {
	await select("Rectangle 1");
	await run("arrange.send-behind-text");
	await run("object.reorder", { object: "Rectangle 3", to: 3 });
	expect(listed()).toEqual(["0 Rectangle 2", "0 Rectangle 3", "0 Rectangle 1"]);
	await run("object.reorder", { object: "Rectangle 1", to: 1 });
	expect(listed()).toEqual(["0 Rectangle 2", "0 Rectangle 3", "0 Rectangle 1"]);
});

test("A renamed object stays selected, and its text keeps the cursor", async () => {
	await select("Rectangle 2");
	await run("object.rename", { object: "Rectangle 2", name: "  Big\nbox " });
	expect(session.state().selection.objects).toEqual(["Big box"]);
	await run("insert.text-box", { design: "Simple Text Box" });
	const { cursor } = session.state().selection;
	const name = cursor?.in !== null && cursor?.in && "object" in cursor.in ? cursor.in.object : "";
	expect(name).not.toBe("");
	await run("object.rename", { object: name, name: "Note" });
	expect(session.state().selection.cursor?.in).toEqual({ object: "Note" });
	await run("edit.undo");
	expect(session.state().selection.cursor?.in).toEqual({ object: name });
});

test("Hiding what is hidden changes nothing", async () => {
	await run("object.hide-all");
	const { undo } = session.state();
	await run("object.hide-all");
	await run("object.visible", { object: "Rectangle 1", on: false });
	expect(session.state().undo).toEqual(undo);
	await run("object.show-all");
	expect(await savedXml()).not.toContain("hidden=");
});

test("An object in line shows no eye and takes no place among the others", async () => {
	await select("Rectangle 2");
	await run("arrange.wrap", { style: "in-line" });
	expect(listed()).toEqual(["0 Rectangle 3", "0 Rectangle 1", "0 Rectangle 2"]);
	await run("object.hide-all");
	expect(hidden()).toEqual(["Rectangle 3", "Rectangle 1"]);
	await expect(run("object.reorder", { object: "Rectangle 2", to: 1 })).rejects.toThrow("in line");
	await run("object.reorder", { object: "Rectangle 1", to: 3 });
	expect(listed()).toEqual(["0 Rectangle 3", "0 Rectangle 1", "0 Rectangle 2"]);
});

test("Wrong values are problems, and nothing changes while Viewing", async () => {
	const before = session.state().undo;
	const place = (to: unknown) => run("object.reorder", { object: "Rectangle 1", to });
	for (const to of [0, 4, 1.5, 1e9, "1"]) await expect(place(to)).rejects.toThrow("number");
	await expect(run("object.visible", { object: "None" })).rejects.toThrow("no object named None");
	await expect(run("object.rename", { object: "Rectangle 1" })).rejects.toThrow("must be text");
	await run("tracking.mode", { mode: "Viewing" });
	await run("object.hide-all");
	await run("object.rename", { object: "Rectangle 1", name: "Box" });
	expect(hidden()).toEqual([]);
	expect(session.state().undo).toEqual(before);
});
