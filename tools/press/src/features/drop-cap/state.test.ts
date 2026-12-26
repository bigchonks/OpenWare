import { strFromU8, strToU8, unzipSync, zipSync } from "fflate";
import { beforeEach, expect, test } from "vitest";
import { createSession } from "../../headless.ts";
import { currentLayout } from "../../model/state.ts";

const LONG = "The quick brown fox jumps over the lazy dog. ".repeat(12).trim();

let session: Awaited<ReturnType<typeof createSession>>;

beforeEach(async () => {
	session = await createSession();
	await session.run("text.type", { text: LONG });
	await session.run("text.place", { paragraph: 1, offset: 5 });
});

const drop = (position: unknown) => session.run("insert.drop-cap", { position });
const format = (args: Record<string, unknown>) => session.run("format.drop-cap", args);
const type = (text: string) => session.run("text.type", { text });
const place = (offset: number) => session.run("text.place", { paragraph: 1, offset });

function paragraphs() {
	return session.state().body.filter((block) => block.kind === "paragraph");
}

const texts = () => paragraphs().map(({ runs }) => runs.map(({ text }) => text).join(""));
const caps = () => paragraphs().map(({ dropCap }) => dropCap?.text ?? null);

async function savedFiles() {
	const { bytes } = await session.save({ name: "cap", format: "docx" });
	return unzipSync(bytes);
}

async function documentXml(): Promise<string> {
	return strFromU8((await savedFiles())["word/document.xml"] ?? new Uint8Array());
}

/** Saves the document and opens it with its main part changed. */
async function reopen(change: (xml: string) => string = (xml) => xml): Promise<void> {
	const files = await savedFiles();
	const xml = strFromU8(files["word/document.xml"] ?? new Uint8Array());
	const bytes = zipSync({ ...files, "word/document.xml": strToU8(change(xml)) });
	await session.open([{ name: "cap.docx", bytes }]);
}

function linesOfFirst() {
	const { lines, document } = currentLayout();
	const [first] = document.body.paragraphs;
	return (first && lines.get(first)) ?? [];
}

test("The text of the first three lines stands beside the letter, whose foot is on the third", async () => {
	await drop("dropped");
	const lines = linesOfFirst().map(({ box }) => box.line);
	const [first, second, third, fourth] = lines;
	const [letter, text] = first?.segments ?? [];
	const edge = (letter?.left ?? 0) + (letter?.width ?? 0);
	expect(letter?.text).toBe("T");
	expect(text?.left).toBeCloseTo(edge);
	expect([second?.left, third?.left]).toEqual([text?.left, text?.left]);
	expect(fourth?.left).toBe(0);
	const depth = (first?.height ?? 0) + (second?.height ?? 0);
	expect(-(letter?.shift ?? 0)).toBeCloseTo(depth);
	const capitals = (letter?.face.capHeight ?? 0) * (letter?.size ?? 0);
	expect(capitals).toBeCloseTo(depth + (text?.face.capHeight ?? 0) * 12, 0);
});

test("A letter in the margin leaves the lines as wide as they were", async () => {
	const before = linesOfFirst().length;
	await format({ position: "In margin", distance: 6 });
	const [line] = linesOfFirst();
	const [letter, text] = line?.box.line.segments ?? [];
	expect(text?.left).toBe(0);
	expect((letter?.left ?? 0) + (letter?.width ?? 0)).toBeCloseTo(-6);
	expect(linesOfFirst()).toHaveLength(before);
});

test("The paragraph after a short one starts below its letter", async () => {
	await session.run("edit.undo");
	await type("One\nTwo");
	const topOfSecond = () => {
		const { lines, document } = currentLayout();
		const second = document.body.paragraphs[1];
		return (second && lines.get(second)?.[0]?.top) ?? 0;
	};
	const before = topOfSecond();
	await place(1);
	await drop("dropped");
	const height = linesOfFirst()[0]?.box.height ?? 0;
	expect(topOfSecond() - before).toBeCloseTo(2 * height);
});

test("Text typed before the letter is dropped too, and after it is like the rest", async () => {
	await drop("dropped");
	await place(1);
	await type("x");
	expect(paragraphs()[0]?.runs[1]?.size).toBe(12);
	expect(caps()).toEqual(["T"]);
	await place(0);
	await type("“");
	expect(caps()).toEqual(["“T"]);
	expect(texts()[0]?.startsWith("“Txhe quick")).toBe(true);
});

test("Enter after the letter and deleting it leave a document that opens", async () => {
	await drop("dropped");
	await place(1);
	await type("\n");
	expect(caps()).toEqual(["T", null]);
	await reopen();
	expect(texts()).toEqual(["T", LONG.slice(1)]);
	await session.run("text.select", { paragraph: 1, start: 0, end: 1 });
	await session.run("text.delete");
	expect(caps()).toEqual([null, null]);
	expect(await documentXml()).not.toContain("press:");
});

test("A letter that is joined to another paragraph is plain text in the file", async () => {
	await session.run("text.place", { paragraph: 1, offset: 0 });
	await type("Before\n");
	await drop("dropped");
	await session.run("text.place", { paragraph: 2, offset: 0 });
	await session.run("text.delete", { what: "character-before" });
	const xml = await documentXml();
	expect(xml).not.toContain("press:");
	expect(xml).not.toContain("w:framePr");
	expect(texts()).toEqual([`Before${LONG}`]);
});

test("Undo, saving and the marks of the text keep the paragraph whole", async () => {
	await drop("in-margin");
	await session.save({ name: "cap", format: "docx" });
	expect(session.state().document.unsaved).toBe(false);
	expect(texts()).toEqual([LONG]);
	expect(caps()).toEqual(["T"]);
	expect(session.state().selection.cursor?.offset).toBe(5);
	await session.run("edit.undo");
	expect(caps()).toEqual([null]);
	expect(session.state().undo).toEqual(["Typing"]);
});

test("Dropping again starts from the size of the text", async () => {
	await format({ position: "Dropped", font: "Merriweather", lines: 10 });
	await drop("dropped");
	const first = paragraphs()[0]?.runs[0];
	await drop("none");
	await drop("dropped");
	expect(paragraphs()[0]?.runs[0]).toEqual(first);
	expect(paragraphs()[0]?.dropCap?.lines).toBe(3);
});

test("A numbered paragraph keeps its number, and its letter gets none", async () => {
	await session.run("paragraph.numbering", { format: "1." });
	await drop("dropped");
	await reopen();
	expect(paragraphs().map(({ list }) => list?.label)).toEqual(["1."]);
	expect(caps()).toEqual(["T"]);
	expect(texts()).toEqual([LONG]);
});

test("Letters that leave no room beside them stand in the line", async () => {
	await session.run("text.select", { paragraph: 1, start: 0, end: 43 });
	await format({ position: "Dropped", lines: 10 });
	const [line] = linesOfFirst();
	expect(line?.box.line.beside).toBe(0);
	expect(linesOfFirst().every(({ box }) => box.line.end > box.line.start)).toBe(true);
});

test("Bad settings are a problem and change nothing", async () => {
	for (const position of [undefined, null, "None", 3, {}]) {
		await expect(drop(position)).rejects.toThrow("position must be one of");
	}
	for (const lines of [0, 11, 2.5, 1e300, Number.NaN, "3", null]) {
		await expect(format({ position: "Dropped", lines })).rejects.toThrow(
			"Lines to drop must be between 1 and 10.",
		);
	}
	for (const distance of [-1, 1585, Number.POSITIVE_INFINITY, []]) {
		await expect(format({ position: "Dropped", distance })).rejects.toThrow(
			"Distance from text must be between 0 and 1584 pt.",
		);
	}
	await expect(format({ position: "Dropped", font: "" })).rejects.toThrow();
	expect(caps()).toEqual([null]);
});

test("A damaged frame reads as far as it makes sense", async () => {
	await drop("dropped");
	await reopen((xml) =>
		xml.replace(/<w:framePr[^>]*>/, '<w:framePr w:dropCap="drop" w:lines="1e9" w:hSpace="-7"/>'),
	);
	expect(paragraphs()[0]?.dropCap).toEqual({ text: "T", position: "dropped", lines: 10 });
	await reopen((xml) => xml.replace(/w:dropCap="[^"]*"/, 'w:dropCap="constructor"'));
	expect(caps()).toEqual([null, null]);
	expect(texts()).toEqual(["T", LONG.slice(1)]);
});
