import { strFromU8, unzipSync } from "fflate";
import { beforeEach, expect, test } from "vitest";
import { createSession } from "../../headless.ts";

let session: Awaited<ReturnType<typeof createSession>>;

beforeEach(async () => {
	session = await createSession();
});

const choose = (shape: string, lock?: boolean) => session.run("shape.choose", { shape, lock });
const draw = (args: object) => session.run("shape.draw", { ...args });
const names = () => session.state().objects.map(({ name }) => name);
const drawn = () => session.state().objects.at(-1);
const type = (text: string) => session.run("text.type", { text });

async function documentXml(): Promise<string> {
	const files = unzipSync((await session.save()).bytes);
	return strFromU8(files["word/document.xml"] ?? new Uint8Array());
}

test("A line drawn back is flipped, keeps its arrows and gets no fill", async () => {
	const name = await draw({ shape: "Line Arrow: Double", x: 300, y: 200, toX: 100, toY: 120 });
	expect(name).toBe("Straight Arrow Connector 1");
	expect(drawn()).toMatchObject({ kind: "connector", flipH: true, flipV: true, width: 200 });
	expect(drawn()?.fill.kind).toBe("none");
	const xml = await documentXml();
	expect(xml).toMatch(/<a:headEnd type="triangle"\/><a:tailEnd type="triangle"\/>/);
	const before = session.state().objects;
	const { bytes } = await session.save();
	await session.open([{ name: "lines.docx", bytes }]);
	expect(session.state().objects).toEqual(before);
});

test("A text box has a fill and an outline of its own and takes text", async () => {
	await draw({ shape: "Text Box", x: 100, y: 100 });
	expect(drawn()).toMatchObject({ name: "Text Box 1", kind: "text-box", line: { width: 0.5 } });
	expect(drawn()?.fill.colour?.theme).toBe("Background 1");
	expect(drawn()?.line.colour?.theme).toBe("Text 1");
	await session.run("text.place", { in: { object: "Text Box 1" }, paragraph: 1 });
	await type("Inside");
	const box = session.state().texts.find((text) => "object" in text.in);
	expect(box?.blocks).toMatchObject([{ runs: [{ text: "Inside" }] }]);
	expect(session.state().menus).toContain("Shape");
});

test("Drawing is one step of Undo, and Repeat draws the shape again", async () => {
	await choose("Heart");
	await draw({ x: 100, y: 100 });
	expect(session.state().undo).toEqual(["Insert Shape"]);
	await session.run("edit.repeat");
	expect(names()).toEqual(["Heart 1", "Heart 2"]);
	await session.run("edit.undo");
	await session.run("edit.undo");
	expect(names()).toEqual([]);
});

test("Typing over a whole paragraph and its mark takes the shapes anchored to it", async () => {
	await type("One\nTwo\nThree");
	await draw({ shape: "Oval", x: 200, y: 73 });
	expect(drawn()?.anchor.paragraph).toBe(1);
	await session.run("text.select", { paragraph: 1, start: 1, to: 2, end: 1 });
	await type("-");
	expect(names()).toEqual(["Oval 1"]);
	await session.run("text.select", { paragraph: 1, start: 0, to: 2, end: 0 });
	await session.run("text.delete");
	expect(names()).toEqual([]);
});

test("A shape drawn while a header is edited goes with the header", async () => {
	await session.run("header.edit");
	await draw({ shape: "Rectangle", x: 100, y: 20 });
	expect(drawn()).toMatchObject({ left: 100, top: 20 });
	expect(drawn()?.anchor.in).toEqual({ header: "primary", section: 1 });
});

test("No shape can be drawn in a note or while viewing", async () => {
	await type("Text");
	await session.run("note.insert-footnote");
	expect(session.state().disabled).toEqual(expect.arrayContaining(["shape.choose", "shape.draw"]));
	await session.run("text.place", { paragraph: 1 });
	expect(session.state().disabled).not.toContain("shape.choose");
});

test("Draft, which shows no floating objects, gives way to Print Layout", async () => {
	await session.run("view.draft");
	await choose("Oval");
	expect(session.state().view).toBe("print-layout");
});

test("shape.choose takes bad input", async () => {
	await choose("Oval", true);
	const before = session.state();
	for (const args of [{}, { shape: "Squircle" }, { shape: 7 }, { shape: "Oval", lock: "yes" }]) {
		await expect(session.run("shape.choose", args)).rejects.toThrow();
		expect({ ...session.state(), problem: null }).toEqual(before);
	}
	await draw({ x: 10, y: 10 });
	expect(names()).toEqual(["Oval 1"]);
});

test("shape.draw takes bad input", async () => {
	const before = session.state();
	const at = { shape: "Oval", x: 10, y: 10 };
	const calls = [
		{ x: 10, y: 10 },
		{ ...at, shape: "Squircle" },
		{ ...at, y: undefined },
		{ ...at, x: 1e12 },
		{ ...at, y: Number.NaN },
		{ ...at, x: "10" },
		{ ...at, toX: 50 },
		{ ...at, toX: 50, toY: Number.POSITIVE_INFINITY },
		{ ...at, toX: 50, toY: 50, shift: "yes" },
		{ ...at, page: 2 },
		{ ...at, page: 0 },
		{ ...at, page: 1.5 },
	];
	for (const args of calls) {
		await expect(draw(args), JSON.stringify(args)).rejects.toThrow();
		expect(session.state().problem).toBeTruthy();
		expect({ ...session.state(), problem: null }).toEqual(before);
	}
});
