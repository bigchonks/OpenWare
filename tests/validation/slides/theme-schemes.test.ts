import { expect, test } from "vitest";
import {
	descendants,
	dialogSettings,
	findAll,
	makeDeck,
	objectNamed,
	openFile,
	openFixture,
	random,
	savePptx,
	selectSlides,
	themeOf,
	word,
} from "./support.ts";
import { builtIn, FONTS, fillOf, hex, otherTheme, runColours, runFonts } from "./support-design.ts";

test("slides.theme-schemes.colours", async () => {
	const values = random("slides.theme-schemes.colours");
	const deck = makeDeck(values);
	const [box] = deck.shapes;
	const ember = builtIn("Ember");
	const scheme = otherTheme(values, "Openware", "Ember", "Night");
	const tool = await openFile(deck.file);
	await selectSlides(tool, 2, 3);
	await tool.run("design.theme", { theme: "Ember", slides: "selected" });
	await tool.run("slide.select", { slide: 1 });
	await tool.run("design.colours", { scheme: scheme.name });
	const title = objectNamed(tool, "Title 1", 1);
	expect(runColours(title)).toEqual([scheme.colours.dark1]);
	expect(runFonts(title)).toEqual(["Inter"]);
	expect(themeOf(tool, 1).colourScheme).toBe(scheme.name);
	expect(themeOf(tool, 2).colours).toMatchObject(ember.colours);
	expect(themeOf(tool, 3).colours).toMatchObject(ember.colours);
	expect(fillOf(tool, box?.name ?? "", 3)).toBe(ember.colours.accent1);
	const pptx = await savePptx(tool);
	const openware = pptx.masters.find((master) => master.theme.name === "Openware");
	expect(openware?.theme.colourScheme).toBe(scheme.name);
});

test("slides.theme-schemes.fonts", async () => {
	const values = random("slides.theme-schemes.fonts");
	const deck = makeDeck(values);
	const [box] = deck.shapes;
	const scheme = otherTheme(values, "Openware");
	const tool = await openFile(deck.file);
	await tool.run("design.fonts", { scheme: scheme.name });
	expect(runFonts(objectNamed(tool, "Title 1", 1))).toEqual([scheme.heading]);
	expect(runFonts(objectNamed(tool, "Subtitle 2", 1))).toEqual([scheme.body]);
	expect(runFonts(objectNamed(tool, box?.name ?? "", 3))).toEqual([scheme.body]);
	expect(fillOf(tool, box?.name ?? "", 3)).toBe(builtIn("Openware").colours.accent1);
	const pptx = await savePptx(tool);
	expect(pptx.masters[0]?.theme.fonts).toMatchObject({
		major: scheme.heading,
		minor: scheme.body,
	});
});

test("slides.theme-schemes.effects", async () => {
	const openware = builtIn("Openware");
	const tool = await openFixture("deck.pptx");
	await tool.run("design.effects", { scheme: "Glow" });
	const theme = themeOf(tool, 1);
	expect(theme.effects).toBe("Glow");
	expect(theme.colours).toMatchObject(openware.colours);
	expect(theme.fonts).toEqual({ heading: "Inter", body: "Inter" });
	const pptx = await savePptx(tool);
	const saved = pptx.masters[0]?.theme;
	expect(saved?.effects).toBe("Glow");
	const styles = findAll(saved?.xml, "a:themeElements/a:fmtScheme/a:effectStyleLst/a:effectStyle");
	expect(styles).toHaveLength(3);
	expect(descendants(styles[2], "a:glow")).not.toHaveLength(0);
});

test("slides.theme-schemes.custom-colours", async () => {
	const values = random("slides.theme-schemes.custom-colours");
	const deck = makeDeck(values);
	const [box, circle] = deck.shapes;
	const openware = builtIn("Openware");
	const name = word(values, deck.titles);
	const colour = hex(values);
	const tool = await openFile(deck.file);
	await tool.run("design.create-theme-colours", { name, colours: { accent1: colour } });
	expect(fillOf(tool, box?.name ?? "", 3)).toBe(colour);
	expect(fillOf(tool, circle?.name ?? "", 3)).toBe(openware.colours.accent2);
	expect(tool.state().customColourSchemes).toContain(name);
	expect(themeOf(tool, 3).colourScheme).toBe(name);
	const pptx = await savePptx(tool);
	const saved = pptx.masters[0]?.theme;
	expect(saved?.colourScheme).toBe(name);
	expect(saved?.colours.accent1).toBe(colour.slice(1));
	expect(saved?.colours.accent2).toBe(openware.colours.accent2.slice(1));
});

test("slides.theme-schemes.custom-fonts", async () => {
	const values = random("slides.theme-schemes.custom-fonts");
	const deck = makeDeck(values);
	const [box] = deck.shapes;
	const [heading = "", body = ""] = values.shuffle(FONTS.filter((font) => font !== "Inter"));
	const name = word(values, deck.titles);
	const tool = await openFile(deck.file);
	await tool.run("design.create-theme-fonts", { headingFont: heading, bodyFont: body, name });
	for (const position of [1, 2, 3]) {
		expect(runFonts(objectNamed(tool, "Title 1", position)), `slide ${position}`).toEqual([
			heading,
		]);
	}
	expect(runFonts(objectNamed(tool, "Subtitle 2", 1))).toEqual([body]);
	expect(runFonts(objectNamed(tool, "Content Placeholder 2", 2))).toEqual([body]);
	expect(runFonts(objectNamed(tool, box?.name ?? "", 3))).toEqual([body]);
	expect(tool.state().customFontSchemes).toContain(name);
	const pptx = await savePptx(tool);
	expect(pptx.masters[0]?.theme.fonts.scheme).toBe(name);
});

test("slides.theme-schemes.settings", async () => {
	const values = random("slides.theme-schemes.settings");
	const tool = await openFixture("deck.pptx");
	const colours = await dialogSettings(tool, "design.create-theme-colours");
	expect(colours.name).toBe("Custom 1");
	const name = word(values);
	expect((await dialogSettings(tool, "design.create-theme-colours", { name })).name).toBe(name);
	const fonts = await dialogSettings(tool, "design.create-theme-fonts");
	expect(fonts).toMatchObject({ headingFont: "Inter", bodyFont: "Inter", name: "Custom 1" });
	const [heading, body] = values.shuffle(FONTS.filter((font) => font !== "Inter"));
	const changed = { headingFont: heading, bodyFont: body, name: word(values, [name]) };
	expect(await dialogSettings(tool, "design.create-theme-fonts", changed)).toMatchObject(changed);
	await tool.run("design.create-theme-colours", { name: "Custom 1" });
	expect((await dialogSettings(tool, "design.create-theme-colours")).name).toBe("Custom 2");
});
