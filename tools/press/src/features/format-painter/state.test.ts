import { strFromU8, unzipSync } from "fflate";
import { beforeEach, expect, test } from "vitest";
import { createSession } from "../../headless.ts";
import { holdPainter, releasePainter } from "../../model/painter.ts";

const COPY = "format.copy-formatting";
const PASTE = "format.paste-formatting";

let session: Awaited<ReturnType<typeof createSession>>;

beforeEach(async () => {
	session = await createSession();
});

const type = (text: string) => session.run("text.type", { text });
const select = (paragraph: number, start: number, end: number) =>
	session.run("text.select", { paragraph, start, to: paragraph, end });
const place = (paragraph: number, offset: number) =>
	session.run("text.place", { paragraph, offset });
const draw = (shape: string, y: number) =>
	session.run("shape.draw", { shape, x: 100, y, toX: 300, toY: y + 60 });
const chooseObjects = (...objects: string[]) => session.run("object.select", { objects });

function paragraph(number: number) {
	const block = session.state().body[number - 1];
	if (block?.kind !== "paragraph") throw new Error(`There is no paragraph ${number}`);
	return block;
}

const boldText = (number: number) =>
	paragraph(number)
		.runs.filter((run) => run.bold)
		.map((run) => run.text)
		.join("|");

async function documentXml(): Promise<string> {
	const files = unzipSync((await session.save()).bytes);
	return strFromU8(files["word/document.xml"] ?? new Uint8Array());
}

test("Text takes the look of the text copied, and gives up its own", async () => {
	await type("Plan the year");
	await select(1, 0, 4);
	await session.run("text.italic");
	await select(1, 5, 8);
	await session.run("text.bold");
	await session.run("text.font-size", { size: 20 });
	await session.run(COPY);
	await select(1, 0, 4);
	await session.run(PASTE);
	expect(paragraph(1).runs[0]).toMatchObject({ text: "Plan", bold: true, italic: false, size: 20 });
	expect(session.state().undo[0]).toBe("Paste Formatting");
	await select(1, 9, 13);
	await session.run(COPY);
	await select(1, 0, 13);
	await session.run(PASTE);
	expect(await documentXml()).not.toMatch(/<w:(b|i|sz)\b/);
});

test("Plain text turns off what the style of the text that takes it turns on", async () => {
	await type("Plan\nThe year");
	await place(1, 0);
	await session.run("style.apply", { style: "Heading 1" });
	await select(2, 4, 8);
	await session.run(COPY);
	await select(1, 0, 2);
	await session.run(PASTE);
	expect(paragraph(1).style).toBe("Heading 1");
	expect(paragraph(1).runs[0]).toMatchObject({
		text: "Pl",
		size: 12,
		colour: { theme: "Automatic" },
	});
});

test("A whole paragraph gives its list, which goes on, to every paragraph touched", async () => {
	await type("One\nTwo\nThree");
	await place(1, 0);
	await session.run("paragraph.numbering");
	await select(1, 0, 3);
	await session.run(COPY);
	await session.run("text.select", { paragraph: 2, start: 1, to: 3, end: 2 });
	await session.run(PASTE);
	expect([1, 2, 3].map((number) => paragraph(number).list?.label)).toEqual(["1.", "2.", "3."]);
	await session.run("edit.undo");
	expect(paragraph(2).list).toBeNull();
	expect(paragraph(3).list).toBeNull();
});

test("Copied formatting goes into another document with the list that it names", async () => {
	await type("One");
	await session.run("paragraph.numbering");
	await select(1, 0, 3);
	await session.run(COPY);
	await session.run("file.new", { unsaved: "discard" });
	await type("Two");
	await select(1, 0, 3);
	await session.run(PASTE);
	expect(paragraph(1).list?.label).toBe("1.");
});

test("A click outside words leaves the painter on, and each click in a word is one step", async () => {
	await type("Plan  the year");
	await select(1, 0, 4);
	await session.run("text.bold");
	const before = session.state().undo.length;
	await session.run("format.painter");
	await place(1, 5);
	expect(session.state().painter).toBe("once");
	await place(1, 7);
	expect(session.state().painter).toBe("off");
	expect(boldText(1)).toBe("Plan|the");
	expect(session.state().undo).toHaveLength(before + 1);
});

test("The painter turns off as it runs again, and locks from once", async () => {
	await type("Plan");
	await session.run("format.painter");
	expect(session.state().pressed).toContain("Format Painter");
	await session.run("format.painter-locked");
	expect(session.state().painter).toBe("locked");
	await session.run("format.painter-locked");
	expect(session.state().painter).toBe("off");
});

test("Escape turns the painter off and leaves the selection", async () => {
	await type("Plan");
	await select(1, 0, 4);
	const { selection } = session.state();
	await session.run("format.painter");
	await session.run("select.none");
	expect(session.state()).toMatchObject({ painter: "off", selection });
});

test("A held painter waits for the end of a drag", async () => {
	await type("Plan the year");
	await select(1, 0, 4);
	await session.run("text.bold");
	await session.run("format.painter");
	holdPainter();
	await select(1, 5, 6);
	await select(1, 5, 8);
	expect(boldText(1)).toBe("Plan");
	expect(releasePainter()).toBe(true);
	await select(1, 5, 8);
	expect(boldText(1)).toBe("Plan|the");
});

test("An object gives what its style draws to others, those in a group too", async () => {
	await draw("Rectangle", 100);
	await draw("Oval", 200);
	await draw("Rectangle", 300);
	const names = session.state().objects.map(({ name }) => name);
	const [source = "", ...others] = names;
	await session.run("insert.text-box", { design: "Simple Text Box" });
	const box = session
		.state()
		.objects.map(({ name }) => name)
		.find((name) => !names.includes(name));
	await chooseObjects(...others);
	await session.run("arrange.group");
	await chooseObjects(source);
	const { fill, line } = session.state().objects.find(({ name }) => name === source) ?? {};
	await session.run("format.painter-locked");
	await chooseObjects(box ?? "");
	expect(session.state().objects.find(({ name }) => name === box)).toMatchObject({ fill, line });
	const group = session.state().objects.find(({ kind }) => kind === "group");
	await chooseObjects(group?.name ?? "");
	for (const child of group?.children ?? []) expect(child).toMatchObject({ fill, line });
	expect(session.state().painter).toBe("locked");
	expect(await documentXml()).not.toContain("phClr");
});

test("Nothing is painted while Viewing", async () => {
	await type("Plan");
	await session.run(COPY);
	await session.run("tracking.mode", { mode: "Viewing" });
	const { disabled } = session.state();
	expect(disabled).toEqual(expect.arrayContaining([PASTE, "format.painter"]));
});
