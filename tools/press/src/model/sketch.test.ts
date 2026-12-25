import { expect, test } from "vitest";
import { faceFor, loadWantedFonts } from "./fonts.ts";
import { Sketch } from "./sketch.ts";

async function loadedFace() {
	const wanted = { font: "Inter", bold: false, italic: false };
	faceFor(wanted);
	await loadWantedFonts();
	return faceFor(wanted);
}

test("A sketch keeps what is drawn inside a matrix or a window in marks of their own", () => {
	const sketch = new Sketch();
	const area = { left: 1, top: 2, width: 3, height: 4 };
	sketch.within([2, 0, 0, 2, 5, 6], () => {
		sketch.clipped(area, () => sketch.fillArea(area, { hex: "#102030" }));
	});
	sketch.line({ left: 0, top: 1 }, { left: 9, top: 1 }, { paint: { hex: "#000000" }, width: 1 });
	expect(sketch.marks).toMatchObject([
		{
			kind: "group",
			matrix: [2, 0, 0, 2, 5, 6],
			marks: [{ kind: "window", area, marks: [{ kind: "path", path: "M1 2L4 2L4 6L1 6Z" }] }],
		},
		{ kind: "path", path: "M0 1L9 1" },
	]);
});

test("A sketch gives each character its place and draws no spaces", async () => {
	const face = await loadedFace();
	const sketch = new Sketch();
	const advances = [10, 5, 10];
	sketch.write({ text: "a b", face, size: 12, colour: "#000000", left: 7, baseline: 20, advances });
	expect(sketch.marks).toMatchObject([
		{ kind: "text", text: "ab", lefts: [7, 22], baseline: 20, size: 12 },
	]);
});

test("A sketch draws a box for a character that no font holds, as the PDF does", async () => {
	const face = await loadedFace();
	const sketch = new Sketch();
	sketch.write({ text: "a\u{13000}", face, size: 10, colour: "#000000", left: 0, baseline: 10 });
	expect(sketch.marks.map(({ kind }) => kind)).toEqual(["text", "path"]);
});
