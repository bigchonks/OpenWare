import { strFromU8, unzipSync } from "fflate";
import { beforeEach, describe, expect, test } from "vitest";
import { createSession } from "../../headless.ts";
import { currentLayout } from "../../model/state.ts";

const SAMPLE = "Type a quote or a summary here.";
const BOX = "Text Box 1";
const INSIDE = { object: BOX };

let session: Awaited<ReturnType<typeof createSession>>;

beforeEach(async () => {
	session = await createSession();
});

const insert = (design: string) => session.run("insert.text-box", { design });
const draw = (shape: string, more: object = {}) =>
	session.run("shape.draw", { shape, x: 100, y: 200, toX: 300, toY: 260, ...more });
const type = (text: string) => session.run("text.type", { text });
const select = (...objects: string[]) => session.run("object.select", { objects });
const named = (name = BOX) => session.state().objects.find((each) => each.name === name);
const textOf = (name = BOX) =>
	session.state().texts.find((text) => "object" in text.in && text.in.object === name);
const isDisabled = (command: string) => session.state().disabled.includes(command);
const settings = (command: string) => session.run("dialog.settings", { command });

async function documentXml(): Promise<string> {
	const files = unzipSync((await session.save()).bytes);
	return strFromU8(files["word/document.xml"] ?? new Uint8Array());
}

describe("insert.text-box", () => {
	const room = 451.3;

	test.each([
		["Simple Text Box", { width: room * 0.4, left: 72 + room * 0.3, wrapping: "square" }],
		["Plain Quote", { width: room * 0.6, left: 72 + room * 0.2, wrapping: "top-and-bottom" }],
		["Bar Quote", { width: room * 0.4, left: 72 + room * 0.6, wrapping: "square" }],
		["Banner Quote", { width: room, left: 72, wrapping: "top-and-bottom" }],
		["Tinted Note", { width: room * 0.4, left: 72, wrapping: "square" }],
		["Outlined Note", { width: room * 0.4, left: 72 + room * 0.6, wrapping: "square" }],
	])("%s stands below the top of the cursor's paragraph", async (design, expected) => {
		expect(await insert(design)).toBe(BOX);
		const box = named();
		expect(box?.width).toBeCloseTo(expected.width, 0);
		expect(box?.left).toBeCloseTo(expected.left, 0);
		expect(box?.top).toBeCloseTo(72 + 14.4, 1);
		expect(box?.wrapping).toBe(expected.wrapping);
		expect(await documentXml()).toContain("<a:spAutoFit/>");
	});

	test.each([
		["Side Panel (Left)", 0],
		["Side Panel (Right)", 595.3 * 0.7],
	])("%s is as high as the page", async (design, left) => {
		await insert(design);
		expect(named()?.top).toBe(0);
		expect(named()?.left).toBeCloseTo(left, 0);
		expect(named()?.width).toBeCloseTo(595.3 * 0.3, 0);
		expect(named()?.height).toBeCloseTo(841.9, 0);
		expect(await documentXml()).toMatch(/<wp:positionV relativeFrom="page"><wp:align>top</);
	});

	test("selects the sample text, which typing replaces in its look", async () => {
		await insert("Banner Quote");
		expect(session.state().selection).toMatchObject({ text: SAMPLE });
		await type("Note");
		expect(textOf()?.blocks).toMatchObject([
			{ align: "centre", runs: [{ text: "Note", bold: true, size: 18 }] },
		]);
	});

	test("is one step of Undo, which Repeat makes again beside the selected box", async () => {
		await insert("Tinted Note");
		expect(session.state().undo).toEqual(["Text Box"]);
		await select(BOX);
		await session.run("edit.repeat");
		expect(session.state().objects.map(({ name }) => name)).toEqual([BOX, "Text Box 2"]);
		await session.run("edit.undo");
		await session.run("edit.undo");
		expect(session.state().objects).toEqual([]);
	});

	test("goes with the header that is edited", async () => {
		await session.run("header.edit");
		await insert("Simple Text Box");
		expect(named()?.anchor.in).toEqual({ header: "primary", section: 1 });
	});

	test("knows its designs alone, and changes nothing for another", async () => {
		await expect(insert("Fancy")).rejects.toThrow("There is no text box design named Fancy.");
		await expect(session.run("insert.text-box")).rejects.toThrow("design must be text.");
		expect(session.state().objects).toEqual([]);
		expect(session.state().undo).toEqual([]);
	});

	test("is disabled in a text box, in a note and while Viewing", async () => {
		expect(isDisabled("insert.text-box")).toBe(false);
		await insert("Simple Text Box");
		expect(isDisabled("insert.text-box")).toBe(true);
		await session.run("text.place", { paragraph: 1 });
		await session.run("note.insert-footnote");
		expect(isDisabled("insert.text-box")).toBe(true);
		await session.run("text.place", { paragraph: 1 });
		await session.run("tracking.mode", { mode: "Viewing" });
		expect(isDisabled("insert.text-box")).toBe(true);
	});
});

describe("shape.edit-text", () => {
	test("gives an empty shape a centred paragraph as one step of Undo", async () => {
		await draw("Rectangle");
		await session.run("shape.edit-text");
		expect(session.state().undo[0]).toBe("Add Text");
		expect(textOf("Rectangle 1")?.blocks).toMatchObject([{ align: "centre", style: "Normal" }]);
		await session.run("edit.undo");
		expect(textOf("Rectangle 1")).toBeUndefined();
	});

	test("puts the cursor at the end of what a box holds", async () => {
		await draw("Text Box");
		await type("One\nTwo");
		await select(BOX);
		const steps = session.state().undo;
		await session.run("shape.edit-text");
		expect(session.state().selection.cursor).toEqual({ in: INSIDE, paragraph: 2, offset: 3 });
		expect(session.state().undo).toEqual(steps);
	});

	test("is only for one shape that can hold text", async () => {
		expect(isDisabled("shape.edit-text")).toBe(true);
		await draw("Line");
		expect(isDisabled("shape.edit-text")).toBe(true);
		await draw("Rectangle");
		expect(isDisabled("shape.edit-text")).toBe(false);
		await draw("Oval");
		await select("Rectangle 2", "Oval 3");
		expect(isDisabled("shape.edit-text")).toBe(true);
	});
});

describe("how text sits in a shape", () => {
	test("a drawn text box has the cursor in it", async () => {
		await draw("Text Box");
		await type("Hello");
		expect(textOf()?.blocks).toMatchObject([{ runs: [{ text: "Hello" }] }]);
	});

	test("is set for every selected shape, and for the one whose text is edited", async () => {
		await draw("Rectangle");
		await draw("Oval");
		await select("Rectangle 1", "Oval 2");
		await session.run("shape.align-text", { alignment: "bottom" });
		expect((await documentXml()).match(/anchor="b"/g)).toHaveLength(2);
		await select("Rectangle 1");
		await session.run("shape.edit-text");
		await session.run("shape.align-text", { alignment: "top" });
		expect(await settings("shape.align-text")).toMatchObject({ alignment: "top" });
		await select("Oval 2");
		expect(await settings("shape.align-text")).toMatchObject({ alignment: "bottom" });
	});

	test("reaches the shapes of a selected group", async () => {
		await draw("Rectangle");
		await draw("Oval", { x: 350, toX: 450 });
		await select("Rectangle 1", "Oval 2");
		await session.run("arrange.group");
		await session.run("shape.text-box", { noRotate: true });
		expect((await documentXml()).match(/upright="1"/g)).toHaveLength(2);
	});

	test("text can only be turned where there is some", async () => {
		await draw("Rectangle");
		expect(isDisabled("shape.text-direction")).toBe(true);
		expect(isDisabled("shape.align-text")).toBe(false);
		await session.run("shape.edit-text");
		expect(isDisabled("shape.text-direction")).toBe(false);
	});

	test("nothing to set changes nothing, and bad settings are problems", async () => {
		await draw("Text Box");
		const steps = session.state().undo;
		await session.run("shape.text-box");
		for (const [args, problem] of [
			[{ left: -1 }, "The margin must be between 0 pt and 1584 pt."],
			[{ top: "wide" }, "The margin must be between 0 pt and 1584 pt."],
			[{ right: Number.NaN }, "The margin must be between 0 pt and 1584 pt."],
			[{ wrapText: 1 }, "wrapText must be true or false."],
		] as const) {
			await expect(session.run("shape.text-box", args)).rejects.toThrow(problem);
		}
		await expect(session.run("shape.align-text", { alignment: "up" })).rejects.toThrow();
		await expect(session.run("shape.text-direction", { direction: "up" })).rejects.toThrow();
		expect(session.state().undo).toEqual(steps);
	});

	test("lines run on past the edge once they do not wrap, to the side their alignment leaves", async () => {
		await draw("Text Box");
		await type("A line that is a good deal longer than the box it is typed in");
		const linesOf = () => currentLayout().objects[0]?.lines ?? [];
		expect(linesOf().length).toBeGreaterThan(1);
		await session.run("shape.text-box", { wrapText: false });
		expect(linesOf()).toHaveLength(1);
		expect(linesOf()[0]?.left).toBeCloseTo(107.2, 1);
		await session.run("paragraph.align-right");
		expect(linesOf()[0]?.left).toBeLessThan(100);
	});

	test("opens again as it was saved", async () => {
		await draw("Text Box");
		await session.run("shape.text-direction", { direction: "rotate-270" });
		await session.run("shape.text-box", { bottom: 20, wrapText: false, noRotate: true });
		const { bytes } = await session.save();
		await session.open([{ name: "box.docx", bytes }]);
		await select(BOX);
		expect(await settings("shape.text-direction")).toEqual({ direction: "rotate-270" });
		expect(await settings("shape.text-box")).toEqual({
			...{ left: 7.2, right: 7.2, top: 3.6, bottom: 20 },
			...{ resizeToFit: false, wrapText: false, noRotate: true },
		});
	});
});

describe("a shape that is resized to fit its text", () => {
	beforeEach(async () => {
		await draw("Text Box");
		await session.run("shape.text-box", { resizeToFit: true });
	});

	test("follows what is typed and taken back, with no step of its own", async () => {
		const one = named()?.height ?? 0;
		expect(one).toBeLessThan(60);
		await type("One\nTwo\nThree");
		const steps = session.state().undo.length;
		expect(named()?.height).toBeGreaterThan(one * 2);
		await session.run("edit.undo");
		expect(named()?.height).toBeCloseTo(one, 1);
		expect(session.state().undo.length).toBeLessThan(steps);
	});

	test("grows across the page once its text is turned", async () => {
		const before = named();
		await session.run("shape.text-direction", { direction: "rotate-90" });
		expect(named()?.height).toBeCloseTo(before?.height ?? 0, 1);
		expect(named()?.width).toBeLessThan(60);
	});

	test("keeps the size its file has until something changes", async () => {
		const { bytes } = await session.save();
		await session.open([{ name: "box.docx", bytes }]);
		expect(session.state().document.unsaved).toBe(false);
	});
});
