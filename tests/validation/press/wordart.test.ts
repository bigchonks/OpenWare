import { expect, test } from "vitest";
import {
	makeLine,
	newDocument,
	numberAt,
	objectNamed,
	openFile,
	type Press,
	random,
	saveDocx,
	selectObjects,
	selectText,
	textAt,
	textOf,
	word,
} from "./support.ts";
import {
	EMU_PER_POINT,
	expectDisabled,
	inBody,
	openDrawing,
	ownLook,
	RECTANGLE,
	savedObject,
	savedRuns,
	TEXT_BOX,
	textColour,
	textInside,
} from "./support-shapes.ts";

const ART = "WordArt 1";

/** The runs of an object in the file saved now, which together hold `text`. */
async function runsHolding(tool: Press, name: string, text: string) {
	const runs = savedRuns(await saveDocx(tool), name);
	expect(textOf({ runs })).toBe(text);
	return runs;
}

test("press.wordart.insert", async () => {
	const typed = word(random("press.wordart.insert"));
	const tool = await newDocument();
	const expectArt = async (text: string) => {
		expect(textInside(tool, ART)).toBe(text);
		for (const run of await runsHolding(tool, ART, text)) {
			expect(run.size, `the size of ${run.text}`).toBe(36);
			expect(textColour(ownLook(run, "w14:textFill")), `the fill of ${run.text}`).toBe("tx1");
			expect(ownLook(run, "w14:shadow"), `the shadow of ${run.text}`).toBeDefined();
		}
	};
	await tool.run("insert.wordart", { style: "Fill: Text 1; Shadow" });
	expect(objectNamed(tool, ART).wrapping).toBe("in-front");
	await expectArt("Your text here");
	expect((await savedObject(tool, ART)).kind, "txBox 1").toBe("text-box");
	await tool.run("text.type", { text: typed });
	await expectArt(typed);
	expect(textAt(tool, 1)).toBe("");
});

test("press.wordart.selection", async () => {
	const values = random("press.wordart.selection");
	const line = makeLine(values);
	const { text } = line.paragraph(1);
	const chosen = line.word(1, values.int(3, 5));
	const tool = await openFile(line.file);
	await selectText(tool, 1, chosen.text);
	await tool.run("insert.wordart", { style: "Fill: Accent 1; Shadow" });
	expect(textInside(tool, ART).trim()).toBe(chosen.text);
	for (const run of savedRuns(await saveDocx(tool), ART)) {
		expect(run.size, `the size of ${run.text}`).toBe(36);
		expect(textColour(ownLook(run, "w14:textFill")), `the fill of ${run.text}`).toBe("accent1");
	}
	const left = textAt(tool, 1);
	expect(left).not.toContain(chosen.text);
	expect(left.startsWith(text.slice(0, chosen.start).trimEnd()), left).toBe(true);
	expect(left.endsWith(text.slice(chosen.end).trimStart()), left).toBe(true);
});

test("press.wordart.transform", async () => {
	const { tool } = await openDrawing(random("press.wordart.transform"), TEXT_BOX);
	const warp = async () =>
		inBody(await savedObject(tool, TEXT_BOX), "a:prstTxWarp")?.attributes.prst;
	await tool.run("shape.text-transform", { warp: "Arch" });
	expect(await warp()).toBe("textArchUp");
	await tool.run("shape.text-transform", { warp: "No Transform" });
	expect([undefined, "textNoShape"]).toContain(await warp());
});

test("press.wordart.fill-outline", async () => {
	const values = random("press.wordart.fill-outline");
	const [fill, outline] = [values.int(1, 6), values.int(1, 6)];
	const weight = values.pick([0.25, 0.5, 0.75, 1, 1.5, 2.25, 3, 4.5, 6]);
	const { tool, note } = await openDrawing(values, TEXT_BOX);
	await tool.run("shape.text-fill", { colour: `Accent ${fill}` });
	await tool.run("shape.text-outline", { colour: `Accent ${outline}`, weight });
	for (const run of await runsHolding(tool, TEXT_BOX, note)) {
		expect(textColour(ownLook(run, "w14:textFill"))).toBe(`accent${fill}`);
		const line = ownLook(run, "w14:textOutline");
		expect(numberAt(line, "w14:w"), "w14:textOutline's w").toBe(weight * EMU_PER_POINT);
		expect(textColour(line)).toBe(`accent${outline}`);
	}
});

test("press.wordart.effects", async () => {
	const values = random("press.wordart.effects");
	const accent = values.int(1, 6);
	const { tool, note } = await openDrawing(values, TEXT_BOX);
	await tool.run("shape.text-glow", { preset: `Glow: 5 pt; Accent colour ${accent}` });
	await tool.run("shape.text-bevel", { preset: "Round" });
	await tool.run("shape.text-rotation-3d", { preset: "Isometric: Left Down" });
	for (const run of await runsHolding(tool, TEXT_BOX, note)) {
		const glow = ownLook(run, "w14:glow");
		expect([numberAt(glow, "w14:rad"), textColour(glow)]).toEqual([63_500, `accent${accent}`]);
	}
	const saved = await savedObject(tool, TEXT_BOX);
	const bevel = inBody(saved, "a:sp3d/a:bevelT");
	expect(bevel, "a:bevelT in the text body").toBeDefined();
	expect(bevel?.attributes.prst ?? "circle", "prst, circle when left out").toBe("circle");
	expect(inBody(saved, "a:scene3d/a:camera")?.attributes.prst).toBe("isometricLeftDown");
});

const EFFECTS = ["w14:shadow", "w14:reflection", "w14:glow", "w14:props3d", "w14:scene3d"];

test("press.wordart.style", async () => {
	const { tool, note } = await openDrawing(random("press.wordart.style"), TEXT_BOX);
	await tool.run("shape.wordart-style", { style: "Fill: Accent 2; Outline: Accent 2" });
	for (const run of await runsHolding(tool, TEXT_BOX, note)) {
		expect(textColour(ownLook(run, "w14:textFill"))).toBe("accent2");
		expect(textColour(ownLook(run, "w14:textOutline"))).toBe("accent2");
	}
	await tool.run("shape.wordart-style", { style: "Clear WordArt" });
	for (const run of await runsHolding(tool, TEXT_BOX, note)) {
		const outline = ownLook(run, "w14:textOutline")?.children.map((child) => child.name) ?? [];
		expect([[], ["w14:noFill"]], "no outline").toContainEqual(outline);
		const own = ["w14:textFill", ...EFFECTS].filter((name) => ownLook(run, name) !== undefined);
		expect(own, "the look the run sets itself").toEqual([]);
	}
	await selectObjects(tool, RECTANGLE);
	expectDisabled(tool, "shape.wordart-style", "shape.text-fill");
});
