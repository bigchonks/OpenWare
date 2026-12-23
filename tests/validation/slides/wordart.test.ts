import { expect, test } from "vitest";
import {
	currentSlide,
	expectNear,
	newPresentation,
	numberAt,
	random,
	savePptx,
	selectObjects,
	TOLERANCE,
	textOf,
	word,
} from "./support.ts";
import {
	boxOf,
	colourIn,
	distinct,
	inBody,
	inRun,
	nth,
	openMade,
	ownLooks,
	runsOf,
	savedShape,
	shapeIn,
	stateRuns,
} from "./support-text.ts";

const EMU = 12_700;

test("slides.wordart.insert", async () => {
	const typed = word(random("slides.wordart.insert"));
	const tool = await newPresentation();
	await tool.run("insert.wordart", { style: "Fill: Text 1; Shadow" });
	await tool.run("text.type", { text: typed });
	const objects = currentSlide(tool).objects;
	expect(objects).toHaveLength(3);
	const art = nth(objects, 2, "object");
	expect(textOf(art)).toBe(typed);
	expectNear(art.left + art.width / 2, 480, TOLERANCE.about, "the centre's x");
	expectNear(art.top + art.height / 2, 270, TOLERANCE.about, "the centre's y");
	expect(distinct(stateRuns(art).map((run) => run.size))).toEqual([54]);
	const runs = runsOf(shapeIn(await savePptx(tool, { format: "pptx" }), 1, art.name));
	expect(runs.map((run) => run.text).join("")).toBe(typed);
	for (const run of runs) {
		expect(colourIn(inRun(run, "a:solidFill")), `fill of ${run.text}`).toBe("tx1");
		expect(inRun(run, "a:effectLst/a:outerShdw"), `shadow of ${run.text}`).toBeDefined();
	}
});

test("slides.wordart.transform", async () => {
	const { tool } = await openMade("slides.wordart.transform");
	const warp = async () =>
		inBody(await savedShape(tool, 1, "Title 1"), "a:prstTxWarp")?.attributes.prst;
	await selectObjects(tool, 1, "Title 1");
	await tool.run("text.transform", { warp: "Arch" });
	expect(await warp()).toBe("textArchUp");
	await tool.run("text.transform", { warp: "No Transform" });
	expect([undefined, "textNoShape"]).toContain(await warp());
});

test("slides.wordart.fill-outline", async () => {
	const { values, deck, tool } = await openMade("slides.wordart.fill-outline");
	const box = boxOf(deck);
	const [fill, outline] = [values.int(1, 6), values.int(1, 6)];
	const weight = values.pick([0.25, 0.5, 0.75, 1, 1.5, 2.25, 3, 4.5, 6]);
	await selectObjects(tool, 3, box.name);
	await tool.run("text.fill", { colour: `Accent ${fill}` });
	await tool.run("text.outline", { colour: `Accent ${outline}`, weight });
	const runs = runsOf(await savedShape(tool, 3, box.name));
	expect(runs.map((run) => run.text).join("")).toBe(box.text);
	for (const run of runs) {
		expect(colourIn(inRun(run, "a:solidFill")), `fill of ${run.text}`).toBe(`accent${fill}`);
		expect(numberAt(inRun(run, "a:ln"), "w"), `a:ln of ${run.text}`).toBe(weight * EMU);
		expect(colourIn(inRun(run, "a:ln/a:solidFill")), `a:ln of ${run.text}`).toBe(
			`accent${outline}`,
		);
	}
});

test("slides.wordart.effects", async () => {
	const { values, deck, tool } = await openMade("slides.wordart.effects");
	const box = boxOf(deck);
	const accent = values.int(1, 6);
	await selectObjects(tool, 3, box.name);
	await tool.run("text.glow", { preset: `Glow: 5 pt; Accent colour ${accent}` });
	await tool.run("text.bevel", { preset: "Round" });
	await tool.run("text.rotation-3d", { preset: "Isometric: Left Down" });
	const shape = await savedShape(tool, 3, box.name);
	const runs = runsOf(shape);
	expect(runs.length).toBeGreaterThan(0);
	for (const run of runs) {
		const glow = inRun(run, "a:effectLst/a:glow");
		expect([numberAt(glow, "rad"), colourIn(glow)], `a:glow of ${run.text}`).toEqual([
			5 * EMU,
			`accent${accent}`,
		]);
	}
	expect(inBody(shape, "a:scene3d/a:camera")?.attributes.prst).toBe("isometricLeftDown");
	const bevel = inBody(shape, "a:sp3d/a:bevelT");
	expect(bevel, "a:bevelT in a:bodyPr's a:sp3d").toBeDefined();
	expect([undefined, "circle"]).toContain(bevel?.attributes.prst);
});

test("slides.wordart.style", async () => {
	const { deck, tool } = await openMade("slides.wordart.style");
	const box = boxOf(deck);
	await selectObjects(tool, 3, box.name);
	await tool.run("format.wordart-style", { style: "Fill: Accent 2; Outline: Accent 2" });
	const styled = runsOf(await savedShape(tool, 3, box.name));
	expect(styled.length).toBeGreaterThan(0);
	for (const run of styled) {
		expect(colourIn(inRun(run, "a:solidFill")), `fill of ${run.text}`).toBe("accent2");
		expect(colourIn(inRun(run, "a:ln/a:solidFill")), `a:ln of ${run.text}`).toBe("accent2");
	}
	await tool.run("format.wordart-style", { style: "Clear WordArt" });
	const cleared = runsOf(await savedShape(tool, 3, box.name));
	expect(cleared.map((run) => run.text).join("")).toBe(box.text);
	for (const run of cleared) expect(ownLooks(run), run.text).toEqual([]);
});
