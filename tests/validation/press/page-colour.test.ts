import { expect, test } from "vitest";
import {
	type Docx,
	dialogSettings,
	expectSettings,
	isOn,
	lighter,
	makeDocument,
	makeLine,
	newDocument,
	openFile,
	openFixture,
	type Press,
	place,
	png,
	problemAfter,
	random,
	saveDocx,
	setting,
	word,
} from "./support.ts";
import {
	accentOf,
	backgroundOf,
	builtIn,
	expectNearColour,
	otherTheme,
	randomHex,
	twoSections,
	vmlColour,
	vmlPicture,
	vmlTarget,
} from "./support-styles.ts";

const fillOf = (tool: Press) => tool.state().document.pageFill;

/** The colour of the pages, which are filled with one. */
function solid(tool: Press) {
	const fill = fillOf(tool);
	if (fill?.kind !== "solid") throw new Error(`The pages have no colour: ${JSON.stringify(fill)}`);
	return fill.colour;
}

const picture = (docx: Docx) => vmlPicture(docx, docx.main, backgroundOf(docx).fill);

test("press.page-colour.theme", async () => {
	const values = random("press.page-colour.theme");
	const accent = values.int(1, 6);
	const [percent, tint] = values.pick([
		[80, "33"],
		[60, "66"],
		[40, "99"],
	] as const);
	const scheme = otherTheme(values);
	const drawn = (colours: typeof scheme.colours) =>
		lighter(accentOf(colours, accent), 1 - percent / 100);
	const first = drawn(builtIn("Openware").colours);
	const colour = `Accent ${accent}, Lighter ${percent}%`;
	const tool = await newDocument();
	await tool.run("design.page-colour", { colour });
	expectNearColour(solid(tool).hex, first);
	expect(solid(tool).theme).toBe(colour);
	const docx = await saveDocx(tool);
	const saved = backgroundOf(docx).background?.attributes ?? {};
	expectNearColour(`#${saved["w:color"]}`, first);
	expect(saved["w:themeColor"]).toBe(`accent${accent}`);
	expect(saved["w:themeTint"]?.toUpperCase()).toBe(tint);
	expect(isOn(setting(docx, "w:displayBackgroundShape"))).toBe(true);
	await tool.run("design.colours", { scheme: scheme.name });
	expectNearColour(solid(tool).hex, drawn(scheme.colours));
});

test("press.page-colour.none", async () => {
	const values = random("press.page-colour.none");
	const { file } = twoSections(makeLine(values), values.int(2, 6));
	const colour = randomHex(values);
	const tool = await openFile(file);
	await place(tool, 2);
	await tool.run("design.page-colour", { colour });
	expect(tool.state().pages).toHaveLength(2);
	expect(solid(tool)).toEqual({ hex: colour, theme: null });
	const saved = backgroundOf(await saveDocx(tool)).background;
	expect(saved?.attributes["w:color"]?.toUpperCase()).toBe(colour.slice(1));
	await tool.run("design.no-page-colour");
	expect(fillOf(tool)).toBeNull();
	expect(backgroundOf(await saveDocx(tool)).background).toBeUndefined();
});

test("press.page-colour.gradient", async () => {
	const values = random("press.page-colour.gradient");
	const report = makeDocument(values);
	const [colour1, colour2] = [randomHex(values), randomHex(values)];
	const look = { colour1, colour2, style: "diagonal-down", variant: 1 };
	const tool = await openFile(report.file);
	await tool.run("design.page-fill-effects", { type: "gradient", colours: "two-colours", ...look });
	expect(fillOf(tool)).toEqual({ kind: "gradient", ...look });
	const { drawn, fill } = backgroundOf(await saveDocx(tool));
	expect(vmlColour(drawn?.attributes.fillcolor)).toBe(colour1);
	expect(fill?.attributes.type).toBe("gradient");
	expect(vmlColour(fill?.attributes.color2)).toBe(colour2);
});

test("press.page-colour.texture-pattern", async () => {
	const values = random("press.page-colour.texture-pattern");
	const report = makeDocument(values);
	const foreground = randomHex(values);
	const tool = await openFile(report.file);
	await tool.run("design.page-fill-effects", { type: "texture", texture: "Canvas" });
	expect(fillOf(tool)).toEqual({ kind: "texture", texture: "Canvas" });
	const textured = await saveDocx(tool);
	const { fill } = backgroundOf(textured);
	expect(fill?.attributes.type).toBe("tile");
	const target = vmlTarget(textured, textured.main, fill);
	expect(textured.contentType(target)).toMatch(/^image\//);
	expect(textured.bytes(target).length).toBeGreaterThan(0);
	const pattern = "Dark upward diagonal";
	await tool.run("design.page-fill-effects", { type: "pattern", pattern, foreground });
	expect(fillOf(tool)).toEqual({ kind: "pattern", pattern, foreground, background: "#FFFFFF" });
	expect(backgroundOf(await saveDocx(tool)).fill?.attributes.type).toBe("pattern");
});

test("press.page-colour.picture", async () => {
	const values = random("press.page-colour.picture");
	const report = makeDocument(values);
	const [width, height] = [values.int(60, 400), values.int(60, 300)];
	const colour = randomHex(values);
	const photo = { name: `${word(values)}.png`, bytes: png(width, height, () => colour) };
	const notes = {
		name: `${word(values).toLowerCase()}.txt`,
		bytes: new TextEncoder().encode(`${word(values)} ${word(values)}\n`),
	};
	const tool = await openFile(report.file);
	await tool.run("design.page-fill-effects", { type: "picture", files: [photo] });
	const docx = await saveDocx(tool);
	expect(backgroundOf(docx).fill?.attributes.type).toBe("frame");
	expect(picture(docx)).toMatchObject({ width, height });
	expect(
		await problemAfter(tool, () =>
			tool.run("design.page-fill-effects", { type: "picture", files: [notes] }),
		),
	).toBe(`Press cannot open ${notes.name}. It is not a picture or is damaged.`);
	expect(fillOf(tool)).toEqual({ kind: "picture" });
	expect(picture(await saveDocx(tool))).toMatchObject({ width, height });
});

test("press.page-colour.settings", async () => {
	const tool = await openFixture("report.docx");
	await expectSettings(tool, "press.page-colour");
	await tool.run("design.page-fill-effects", { type: "texture", texture: "Canvas" });
	expect(await dialogSettings(tool, "design.page-fill-effects")).toMatchObject({
		type: "texture",
		texture: "Canvas",
	});
});
