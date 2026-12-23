import { expect, test } from "vitest";
import {
	expectFrame,
	find,
	numberAt,
	objectNamed,
	openFixture,
	random,
	savePptx,
} from "./support.ts";
import { byLocalName, makePicture, savedPicture } from "./support-media.ts";

const EMU_PER_POINT = 12_700;

test("slides.picture-styles.white-frame", async () => {
	const picture = makePicture(random("slides.picture-styles.white-frame"));
	const tool = await openFixture("blank.pptx");
	await tool.run("insert.pictures", { files: [picture.file] });
	await tool.run("picture.style", { style: "White Frame" });
	expectFrame(objectNamed(tool, "Picture 1", 1), picture.frame);
	const { shape } = savedPicture(await savePptx(tool), "Picture 1");
	expect(shape.geometry).toBe("rect");
	expect(numberAt(shape.line?.xml, "w"), "a:ln w").toBe(76_200);
	expect(shape.line?.fill?.colour).toMatchObject({ kind: "rgb", value: "FFFFFF" });
	const shadow = find(shape.xml, "p:spPr/a:effectLst/a:outerShdw");
	expect(shadow?.attributes).toMatchObject({ blurRad: "50800", dist: "25400", dir: "5400000" });
	const black = find(shadow, "a:srgbClr");
	expect(black?.attributes.val?.toUpperCase()).toBe("000000");
	expect(numberAt(find(black, "a:alpha"), "val"), "the shadow's alpha").toBe(40_000);
});

test("slides.picture-styles.replace", async () => {
	const picture = makePicture(random("slides.picture-styles.replace"));
	const tool = await openFixture("blank.pptx");
	await tool.run("insert.pictures", { files: [picture.file] });
	await tool.run("picture.style", { style: "White Frame" });
	await tool.run("picture.style", { style: "Soft Oval" });
	const { shape } = savedPicture(await savePptx(tool), "Picture 1");
	expect(shape.geometry).toBe("ellipse");
	const softEdge = find(shape.xml, "p:spPr/a:effectLst/a:softEdge");
	expect(numberAt(softEdge, "rad"), "a:softEdge rad").toBe(127_000);
	expect(shape.effects).not.toContain("a:outerShdw");
	expect(shape.line === null || shape.line.fill?.kind === "none", "no border").toBe(true);
});

test("slides.picture-styles.border", async () => {
	const values = random("slides.picture-styles.border");
	const picture = makePicture(values);
	const accent = values.int(1, 6);
	const weight = values.pick([0.25, 0.5, 1, 1.5, 2.25, 3, 4.5, 6]);
	const tool = await openFixture("blank.pptx");
	await tool.run("insert.pictures", { files: [picture.file] });
	const line = async () => savedPicture(await savePptx(tool), "Picture 1").shape.line;
	await tool.run("picture.border", { colour: `Accent ${accent}` });
	const coloured = await line();
	expect(numberAt(coloured?.xml, "w"), "a:ln w after the colour").toBe(9525);
	expect(coloured?.fill?.colour).toMatchObject({ kind: "scheme", value: `accent${accent}` });
	await tool.run("picture.border", { weight });
	expect(numberAt((await line())?.xml, "w"), "a:ln w after the weight").toBe(
		weight * EMU_PER_POINT,
	);
	await tool.run("picture.border", { dash: "Dash" });
	expect((await line())?.dash).toBe("dash");
	await tool.run("picture.border", { colour: "none" });
	expect((await line())?.fill?.kind).toBe("none");
});

test("slides.picture-styles.sketched", async () => {
	const values = random("slides.picture-styles.sketched");
	const picture = makePicture(values);
	const sketched = values.pick(["Curved", "Freehand", "Scribble"]);
	const tool = await openFixture("blank.pptx");
	await tool.run("insert.pictures", { files: [picture.file] });
	const sketch = async () =>
		byLocalName(
			savedPicture(await savePptx(tool), "Picture 1").shape.line?.xml,
			"lineSketchStyleProps",
		);
	await tool.run("picture.border", { colour: "Text 1" });
	await tool.run("picture.border", { sketched });
	const props = await sketch();
	expect(props, "ask:lineSketchStyleProps").toHaveLength(1);
	expect(byLocalName(props[0], `lineSketch${sketched}`), `ask:lineSketch${sketched}`).toHaveLength(
		1,
	);
	await tool.run("picture.border", { sketched: "none" });
	expect(await sketch(), "ask:lineSketchStyleProps after the straight line").toEqual([]);
});

test("slides.picture-styles.effects", async () => {
	const values = random("slides.picture-styles.effects");
	const picture = makePicture(values);
	const size = values.pick([1, 2.5, 5, 10, 25, 50]);
	const tool = await openFixture("blank.pptx");
	await tool.run("insert.pictures", { files: [picture.file] });
	await tool.run("picture.effects", { effect: "Soft Edges", preset: `${size} pt` });
	await tool.run("picture.effects", { effect: "Bevel", preset: "Round" });
	const first = savedPicture(await savePptx(tool), "Picture 1").shape;
	const softEdge = find(first.xml, "p:spPr/a:effectLst/a:softEdge");
	expect(numberAt(softEdge, "rad"), "a:softEdge rad").toBe(size * EMU_PER_POINT);
	const bevel = find(first.xml, "p:spPr/a:sp3d/a:bevelT");
	expect(bevel, "a:sp3d/a:bevelT").toBeDefined();
	// a:bevelT's defaults are a circle 6 pt wide and high.
	expect(bevel?.attributes.prst ?? "circle").toBe("circle");
	expect([numberAt(bevel, "w") ?? 76_200, numberAt(bevel, "h") ?? 76_200]).toEqual([
		76_200, 76_200,
	]);
	await tool.run("picture.effects", { effect: "Soft Edges", preset: "No Soft Edges" });
	const last = savedPicture(await savePptx(tool), "Picture 1").shape;
	expect(find(last.xml, "p:spPr/a:effectLst/a:softEdge"), "a:softEdge").toBeUndefined();
	expect(find(last.xml, "p:spPr/a:sp3d/a:bevelT"), "a:sp3d/a:bevelT").toBeDefined();
});
