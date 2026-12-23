import { expect, test } from "vitest";
import {
	descendants,
	dialogSettings,
	expectSettings,
	findAll,
	makeDocument,
	makeShapes,
	newDocument,
	objectNamed,
	openFile,
	openFixture,
	paragraphAt,
	problemAfter,
	random,
	runsBetween,
	saveDocx,
	word,
} from "./support.ts";
import {
	builtIn,
	fontsAt,
	otherTheme,
	randomHex,
	twoFonts,
	withParagraphs,
} from "./support-styles.ts";

const OPENWARE = builtIn("Openware");

test("press.theme-schemes.colours", async () => {
	const scheme = otherTheme(random("press.theme-schemes.colours"));
	const tool = await newDocument();
	await tool.run("design.colours", { scheme: scheme.name });
	const { theme } = tool.state().document;
	expect(theme.colourScheme).toBe(scheme.name);
	expect(theme.colours).toMatchObject(scheme.colours);
	expect(theme.fonts).toMatchObject({ heading: "Inter", body: "Inter" });
	expect(theme.effects).toBe("Flat");
	const saved = (await saveDocx(tool)).theme;
	expect(saved?.name).toBe("Openware");
	expect(saved?.colourScheme).toBe(scheme.name);
	expect(saved?.colours.accent1).toBe(scheme.colours.accent1.slice(1));
});

test("press.theme-schemes.fonts", async () => {
	const values = random("press.theme-schemes.fonts");
	const report = makeDocument(values);
	const scheme = otherTheme(values);
	const [font] = twoFonts(values, scheme.heading, scheme.body);
	const { text } = report.paragraph(3);
	const own = report.word(3, values.int(2, 8));
	const runs = [text.slice(0, own.start), { text: own.text, font }, text.slice(own.end)];
	const tool = await openFile(withParagraphs(report, { 3: { text: runs } }));
	await tool.run("design.fonts", { scheme: scheme.name });
	for (const number of [2, 4, 6]) expect(fontsAt(tool, number)).toEqual([scheme.heading]);
	for (const number of [5, 10, 11]) expect(fontsAt(tool, number)).toEqual([scheme.body]);
	const fonts = (start: number, end: number) => [
		...new Set(runsBetween(paragraphAt(tool, 3), start, end).map((run) => run.font)),
	];
	expect(fonts(own.start, own.end)).toEqual([font]);
	expect(fonts(0, own.start)).toEqual([scheme.body]);
	expect(fonts(own.end, text.length)).toEqual([scheme.body]);
	expect(tool.state().document.theme.colours.accent1).toBe(OPENWARE.colours.accent1);
	expect((await saveDocx(tool)).theme?.fonts).toMatchObject({
		major: scheme.heading,
		minor: scheme.body,
	});
});

test("press.theme-schemes.effects", async () => {
	const tool = await openFixture("shapes.docx");
	await tool.run("design.effects", { scheme: "Glow" });
	const { theme } = tool.state().document;
	expect(theme.effects).toBe("Glow");
	expect(theme.colours).toMatchObject(OPENWARE.colours);
	expect(theme.fonts).toMatchObject({ heading: "Inter", body: "Inter" });
	const saved = (await saveDocx(tool)).theme;
	expect(saved?.effects).toBe("Glow");
	const styles = findAll(saved?.xml, "a:themeElements/a:fmtScheme/a:effectStyleLst/a:effectStyle");
	expect(styles).toHaveLength(3);
	expect(descendants(styles[2], "a:glow")).not.toHaveLength(0);
});

test("press.theme-schemes.custom-colours", async () => {
	const values = random("press.theme-schemes.custom-colours");
	const shapes = makeShapes(values);
	const [name, colour] = [word(values), randomHex(values)];
	const tool = await openFile(shapes.file);
	await tool.run("design.create-theme-colours", { name, colours: { accent1: colour } });
	expect(objectNamed(tool, "Rectangle 1").fill.colour?.hex).toBe(colour);
	expect(objectNamed(tool, "Oval 2").fill.colour?.hex).toBe(OPENWARE.colours.accent2);
	await tool.run("file.new", { unsaved: "discard" });
	await tool.run("design.colours", { scheme: name });
	expect(tool.state().document.theme.colourScheme).toBe(name);
	const saved = (await saveDocx(tool)).theme;
	expect(saved?.colourScheme).toBe(name);
	expect(saved?.colours.accent1).toBe(colour.slice(1));
	expect(saved?.colours.accent2).toBe(OPENWARE.colours.accent2.slice(1));
});

test("press.theme-schemes.custom-fonts", async () => {
	const values = random("press.theme-schemes.custom-fonts");
	const report = makeDocument(values);
	const name = word(values);
	const [headingFont, bodyFont] = twoFonts(values);
	const tool = await openFile(report.file);
	const expectFonts = () => {
		for (const number of [2, 4, 6]) expect(fontsAt(tool, number)).toEqual([headingFont]);
		for (const number of [3, 5, 10]) expect(fontsAt(tool, number)).toEqual([bodyFont]);
	};
	await tool.run("design.create-theme-fonts", { headingFont, bodyFont, name });
	expectFonts();
	await tool.run("design.delete-scheme", { kind: "fonts", name });
	expectFonts();
	expect(await problemAfter(tool, () => tool.run("design.fonts", { scheme: name }))).toBe(
		`There is no font scheme named ${name}.`,
	);
	expectFonts();
	expect((await saveDocx(tool)).theme?.fonts).toMatchObject({
		scheme: name,
		major: headingFont,
		minor: bodyFont,
	});
});

test("press.theme-schemes.settings", async () => {
	const tool = await openFixture("report.docx");
	await expectSettings(tool, "press.theme-schemes");
	await tool.run("design.create-theme-colours", { name: "Custom 1" });
	expect((await dialogSettings(tool, "design.create-theme-colours")).name).toBe("Custom 2");
});
