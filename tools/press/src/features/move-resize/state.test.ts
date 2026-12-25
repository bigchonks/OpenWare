import { strFromU8, strToU8, unzipSync, zipSync } from "fflate";
import { beforeEach, expect, test } from "vitest";
import { createSession } from "../../headless.ts";

let session: Awaited<ReturnType<typeof createSession>>;

const NAME = "Rectangle 1";

const run = (command: string, args: object = {}) => session.run(command, { ...args });
const objects = () => session.state().objects;
const named = (name: string) => objects().find((each) => each.name === name);
const textOf = (number: number) => {
	const block = session.state().body[number - 1];
	return block?.kind === "paragraph" ? block.runs.map(({ text }) => text).join("") : undefined;
};

/** Opens the document as it is saved with its text changed. */
async function reopenWith(change: (xml: string) => string): Promise<void> {
	const files = unzipSync((await session.save()).bytes);
	const xml = strFromU8(files["word/document.xml"] ?? new Uint8Array());
	files["word/document.xml"] = strToU8(change(xml));
	await session.open([{ name: "changed.docx", bytes: zipSync(files) }]);
}

/** Draws Rectangle 1 at 100, 200 pt, 150 x 100 pt. */
async function drawRectangle(): Promise<void> {
	await run("shape.draw", { shape: "Rectangle", x: 100, y: 200, toX: 250, toY: 300 });
}

/** Puts Rectangle 1 in line at its anchor in the saved file. */
async function setInLine(): Promise<void> {
	await reopenWith((xml) =>
		xml
			.replace(
				/<wp:anchor [^>]*>/,
				'<wp:inline xmlns:wp="http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing">',
			)
			.replace("</wp:anchor>", "</wp:inline>")
			.replace(/<wp:(simplePos|wrapNone)[^>]*\/>/g, "")
			.replace(/<wp:position[HV].*?<\/wp:position[HV]>/g, ""),
	);
}

beforeEach(async () => {
	session = await createSession();
});

test("A dragged object snaps to the guides near it, and with Alt to none", async () => {
	await drawRectangle();
	await run("object.drag", { x: 175, y: 250, toX: 299, toY: 520 });
	expect(named(NAME)?.left).toBeCloseTo(222.65, 1);
	expect(named(NAME)?.top).toBeCloseTo(470);
	expect(session.state().undo).toEqual(["Move Object", "Insert Shape"]);
	await run("edit.undo");
	await run("object.drag", { x: 175, y: 250, toX: 299, toY: 520, alt: true });
	expect(named(NAME)?.left).toBeCloseTo(224);
});

test("The anchor goes with the object to another paragraph and page, unless it is locked", async () => {
	await run("text.type", { text: `One\nTwo${"\n".repeat(45)}Last` });
	await run("shape.draw", { shape: "Rectangle", page: 1, x: 100, y: 200, toX: 250, toY: 300 });
	const drag = { page: 1, x: 175, y: 250, toPage: 2, toX: 175, toY: 250, alt: true };
	const before = named(NAME)?.anchor.paragraph ?? 0;
	await run("object.drag", drag);
	expect(named(NAME)).toMatchObject({ page: 2, width: 150, height: 100 });
	expect(named(NAME)?.top).toBeCloseTo(200);
	expect(named(NAME)?.anchor.paragraph).toBeGreaterThan(before);
	await run("edit.undo");
	await reopenWith((xml) => xml.replace('locked="0"', 'locked="1"'));
	await run("object.drag", { ...drag, toY: 600 });
	expect(named(NAME)).toMatchObject({ page: 1, anchor: { paragraph: before } });
	expect(named(NAME)?.top).toBeCloseTo(550);
});

test("Copies get names and an order of their own, and the originals stay", async () => {
	await drawRectangle();
	await run("shape.draw", { shape: "Oval", x: 300, y: 200, toX: 400, toY: 300 });
	await run("object.select", { objects: [NAME, "Oval 2"] });
	const drag = { x: 175, y: 250, toX: 175, toY: 450, ctrl: true, alt: true };
	await run("object.drag", drag);
	expect(objects().map(({ name }) => name)).toEqual([NAME, "Oval 2", "Rectangle 3", "Oval 4"]);
	expect(session.state().selection.objects).toEqual(["Rectangle 3", "Oval 4"]);
	expect(named("Oval 4")?.top).toBeCloseTo(400);
	const { bytes } = await session.save();
	const before = objects();
	await session.open([{ name: "copied.docx", bytes }]);
	expect(objects()).toEqual(before);
});

test("An object in line goes to the place it is dropped on, and is one step of Undo", async () => {
	await run("text.type", { text: "One\nTwo" });
	await drawRectangle();
	await setInLine();
	const { anchor, left = 0, top = 0 } = named(NAME) ?? {};
	expect(anchor).toEqual({ in: null, paragraph: 2, offset: 0 });
	const from = { x: left + 5, y: top + 5 };
	await run("object.drag", { ...from, toX: 500, toY: 80 });
	expect([textOf(1), textOf(2)]).toEqual(["One\uFFFC", "Two"]);
	expect(session.state().undo).toEqual(["Move Object"]);
	await run("edit.undo");
	expect([textOf(1), textOf(2)]).toEqual(["One", "\uFFFCTwo"]);
	await run("object.drag", { ...from, toX: left, toY: top + 5 });
	expect(session.state().undo).toEqual([]);
	expect(session.state().disabled).toContain("object.nudge");
	expect(session.state().disabled).not.toContain("object.resize-key");
});

test("Moving in line is tracked, and moving a floating object is not", async () => {
	await run("text.type", { text: "One\nTwo" });
	await drawRectangle();
	await run("tracking.track-changes");
	await run("object.select", { objects: [NAME] });
	await run("object.nudge", { direction: "up" });
	expect(session.state().changes).toEqual([]);
	await run("tracking.track-changes");
	await setInLine();
	await run("tracking.track-changes");
	const { left = 0, top = 0 } = named(NAME) ?? {};
	await run("object.drag", { x: left + 5, y: top + 5, toX: 500, toY: 80 });
	expect(session.state().changes.map(({ kind }) => kind)).toHaveLength(2);
	expect(session.state().selection.objects).toEqual(["Rectangle 2"]);
});

test("Several objects are resized in the same proportion", async () => {
	await drawRectangle();
	await run("shape.draw", { shape: "Oval", x: 300, y: 200, toX: 400, toY: 300 });
	await run("object.select", { objects: [NAME, "Oval 2"] });
	await run("object.resize", { handle: "right", toX: 400, toY: 250 });
	expect(named(NAME)).toMatchObject({ left: 100, width: 300, height: 100 });
	expect(named("Oval 2")).toMatchObject({ left: 300, width: 200, height: 100 });
	await run("object.resize", { handle: "bottom", toX: 0, toY: 250, object: "Oval 2" });
	expect(objects().map(({ height }) => height)).toEqual([50, 50]);
	for (let pressed = 0; pressed < 8; pressed += 1) {
		await run("object.resize-key", { direction: "down" });
	}
	expect(named(NAME)?.height).toBe(1);
});

test("What cannot be done is a problem and changes nothing", async () => {
	await expect(run("object.drag", { x: 1, y: 1, toX: 9, toY: 9 })).rejects.toThrow(
		"Select an object",
	);
	await drawRectangle();
	const before = objects();
	const tooLarge = "The size must be between 0 pt and 1584 pt.";
	const far = { handle: "right", toX: 2100, toY: 250 };
	await expect(run("object.resize", far)).rejects.toThrow(tooLarge);
	await expect(run("object.resize", { handle: "middle", toX: 1, toY: 1 })).rejects.toThrow();
	await expect(run("object.drag", { x: 175, y: 250, toX: 1e9, toY: 1 })).rejects.toThrow();
	await expect(run("object.nudge", {})).rejects.toThrow("direction must be one of");
	expect(objects()).toEqual(before);
});
