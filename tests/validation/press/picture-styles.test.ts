import { expect, test } from "vitest";
import {
	type DocxObject,
	descendants,
	find,
	numberAt,
	objectNamed,
	random,
	type XmlElement,
} from "./support.ts";
import { expectSize, openPicture, savePicture } from "./support-media.ts";

const properties = (object: DocxObject) => find(object.graphic, "pic:spPr");
const effect = (object: DocxObject, name: string) =>
	find(properties(object), `a:effectLst/${name}`);

/** A colour of its own as RRGGBB, written as RGB or as the preset or system black or white. */
function rgbOf(element: XmlElement | undefined): string | undefined {
	const colour = element?.children[0];
	const value = colour?.attributes.lastClr ?? colour?.attributes.val;
	return { black: "000000", white: "FFFFFF" }[value ?? ""] ?? value?.toUpperCase();
}

test("press.picture-styles.white-frame", async () => {
	const { tool, picture } = await openPicture(random("press.picture-styles.white-frame"));
	await tool.run("picture.style", { style: "White Frame" });
	expectSize(objectNamed(tool, "Picture 1"), picture.frame);
	expect(objectNamed(tool, "Picture 1").wrapping).toBe("in-line");
	const { object } = await savePicture(tool);
	expect([object.wrapping, object.geometry]).toEqual(["in-line", "rect"]);
	expect(object.line?.fill?.kind, "the border's fill").toBe("solid");
	expect(rgbOf(object.line?.fill?.xml), "the border's colour").toBe("FFFFFF");
	expect(numberAt(object.line?.xml, "w"), "the border's w").toBe(76200);
	const shadow = effect(object, "a:outerShdw");
	expect(
		["blurRad", "dist", "dir"].map((name) => numberAt(shadow, name)),
		"the shadow's blurRad, dist and dir",
	).toEqual([50800, 25400, 5400000]);
	expect(rgbOf(shadow), "the shadow's colour").toBe("000000");
	expect(numberAt(find(shadow?.children[0], "a:alpha"), "val"), "the shadow's alpha").toBe(40000);
});

test("press.picture-styles.replace", async () => {
	const { tool } = await openPicture(random("press.picture-styles.replace"));
	await tool.run("picture.style", { style: "White Frame" });
	await tool.run("picture.style", { style: "Soft Oval" });
	const { object } = await savePicture(tool);
	expect(object.geometry).toBe("ellipse");
	expect(numberAt(effect(object, "a:softEdge"), "rad"), "a:softEdge rad").toBe(127000);
	expect(effect(object, "a:outerShdw"), "a:outerShdw").toBeUndefined();
	expect(object.line?.fill?.kind ?? "none", "the border").toBe("none");
});

test("press.picture-styles.border", async () => {
	const values = random("press.picture-styles.border");
	const accent = values.int(1, 6);
	const weight = values.pick([1.5, 2.25, 3, 4.5, 6]);
	const { tool } = await openPicture(values);
	const lineAfter = async (args: Record<string, unknown>) => {
		await tool.run("picture.border", args);
		return (await savePicture(tool)).object.line;
	};
	const coloured = await lineAfter({ colour: `Accent ${accent}` });
	expect(numberAt(coloured?.xml, "w"), "w").toBe(9525);
	expect(coloured?.fill?.colour).toMatchObject({ kind: "scheme", value: `accent${accent}` });
	expect(numberAt((await lineAfter({ weight }))?.xml, "w"), "w").toBe(weight * 12_700);
	expect((await lineAfter({ dash: "Dash" }))?.dash).toBe("dash");
	expect((await lineAfter({ colour: "none" }))?.fill?.kind).toBe("none");
});

test("press.picture-styles.sketched", async () => {
	const { tool } = await openPicture(random("press.picture-styles.sketched"));
	const scribbles = async () =>
		descendants((await savePicture(tool)).object.line?.xml, "ask:lineSketchStyleProps").flatMap(
			(sketch) => descendants(sketch, "ask:lineSketchScribble"),
		);
	await tool.run("picture.border", { colour: "Text 1" });
	await tool.run("picture.border", { sketched: "Scribble" });
	expect(await scribbles(), "ask:lineSketchScribble after Scribble").toHaveLength(1);
	await tool.run("picture.border", { sketched: "none" });
	expect(await scribbles(), "ask:lineSketchScribble after the straight line").toEqual([]);
});

test("press.picture-styles.effects", async () => {
	const { tool } = await openPicture(random("press.picture-styles.effects"));
	const saved = async () => {
		const { object } = await savePicture(tool);
		const bevel = find(properties(object), "a:sp3d/a:bevelT");
		return {
			softEdge: numberAt(effect(object, "a:softEdge"), "rad"),
			// The schema's defaults for a bevel are circle, 76200 and 76200.
			bevel: bevel && {
				preset: bevel.attributes.prst ?? "circle",
				width: numberAt(bevel, "w") ?? 76200,
				height: numberAt(bevel, "h") ?? 76200,
			},
		};
	};
	await tool.run("picture.effects", { effect: "Soft Edges", preset: "10 pt" });
	await tool.run("picture.effects", { effect: "Bevel", preset: "Round" });
	const bevel = { preset: "circle", width: 76200, height: 76200 };
	expect(await saved()).toEqual({ softEdge: 127000, bevel });
	await tool.run("picture.effects", { effect: "Soft Edges", preset: "No Soft Edges" });
	expect(await saved()).toEqual({ softEdge: undefined, bevel });
});
