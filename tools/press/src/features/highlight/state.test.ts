import { strFromU8, unzipSync } from "fflate";
import { beforeEach, expect, test } from "vitest";
import { createSession } from "../../headless.ts";
import { holdPainter, releasePainter } from "../../model/painter.ts";

const HIGHLIGHT = "text.highlight";
const STOP = "text.stop-highlighting";

let session: Awaited<ReturnType<typeof createSession>>;

beforeEach(async () => {
	session = await createSession();
	await session.run("text.type", { text: "Plan the year" });
});

const select = (start: number, end: number) =>
	session.run("text.select", { paragraph: 1, start, to: 1, end });
const place = (offset: number) => session.run("text.place", { paragraph: 1, offset });

/** What the saved document's highlights are, in the order of the text. */
async function highlights(): Promise<string[]> {
	const files = unzipSync((await session.save()).bytes);
	const xml = strFromU8(files["word/document.xml"] ?? new Uint8Array());
	return [...xml.matchAll(/<w:highlight w:val="(\w+)"/g)].map(([, value]) => value ?? "");
}

test("The button highlights in the colour chosen last, Yellow at first", async () => {
	await select(0, 4);
	await session.run(HIGHLIGHT);
	expect(await highlights()).toEqual(["yellow"]);
	expect(session.state().undo[0]).toBe("Text Highlight Colour");
	await session.run(HIGHLIGHT, { colour: "Pink" });
	await select(9, 13);
	await session.run(HIGHLIGHT);
	expect(await highlights()).toEqual(["magenta", "magenta"]);
	expect(session.state().highlighter).toBeNull();
});

test("A colour that is none is a problem and changes nothing", async () => {
	await select(0, 4);
	const { body } = session.state();
	for (const colour of [null, 3, "", "yellow", "Orange", "toString", "x".repeat(100_000), {}]) {
		await expect(session.run(HIGHLIGHT, { colour })).rejects.toThrow("colour");
	}
	expect(session.state()).toMatchObject({ body, highlighter: null });
	await session.run(HIGHLIGHT);
	expect(await highlights()).toEqual(["yellow"]);
});

test("The pen waits for the end of a drag, and highlights it as one step", async () => {
	await place(1);
	await session.run(HIGHLIGHT, { colour: "Teal" });
	const { undo } = session.state();
	holdPainter();
	await select(5, 6);
	await select(5, 8);
	expect(await highlights()).toEqual([]);
	expect(releasePainter()).toBe(true);
	await select(5, 8);
	expect(await highlights()).toEqual(["darkCyan"]);
	expect(session.state().undo).toHaveLength(undo.length + 1);
});

test("A click with the pen formats nothing, and Escape puts it away", async () => {
	await place(1);
	await session.run(HIGHLIGHT);
	await place(6);
	expect(await highlights()).toEqual([]);
	expect(session.state().pressed).toContain("Text Highlight Colour");
	await session.run("select.none");
	expect(session.state()).toMatchObject({ highlighter: null });
	expect(session.state().disabled).toContain(STOP);
});

test("The pen with No Colour rubs highlights out", async () => {
	await select(0, 13);
	await session.run(HIGHLIGHT, { colour: "Green" });
	await place(1);
	await session.run(HIGHLIGHT, { colour: "No Colour" });
	await select(0, 13);
	expect(await highlights()).toEqual([]);
});

test("Format Painter and the pen are never on together", async () => {
	await place(1);
	await session.run("format.painter-locked");
	await session.run(HIGHLIGHT);
	expect(session.state()).toMatchObject({ painter: "off", highlighter: "Yellow" });
	await session.run("format.painter");
	expect(session.state()).toMatchObject({ painter: "once", highlighter: null });
});

test("While Viewing the pen changes nothing", async () => {
	await place(1);
	await session.run(HIGHLIGHT);
	await session.run("tracking.mode", { mode: "Viewing" });
	await select(0, 4);
	expect(await highlights()).toEqual([]);
	expect(session.state().disabled).toContain(HIGHLIGHT);
});

test("Automatic text turns white on a dark highlight", async () => {
	const colour = () => {
		const [block] = session.state().body;
		return block?.kind === "paragraph" ? block.runs[0]?.colour : undefined;
	};
	await select(0, 13);
	await session.run(HIGHLIGHT, { colour: "Black" });
	expect(colour()).toEqual({ hex: "#FFFFFF", theme: "Automatic" });
	await session.run(HIGHLIGHT, { colour: "Yellow" });
	expect(colour()).toEqual({ hex: "#000000", theme: "Automatic" });
});
