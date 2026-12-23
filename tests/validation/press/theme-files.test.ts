import { expect, test } from "vitest";
import {
	expectNear,
	makeDocument,
	openFile,
	openPackage,
	type Press,
	paragraphAt,
	problemAfter,
	random,
	readTheme,
	saveDocx,
	stylesIn,
	TOLERANCE,
	tableAt,
	tableCount,
	tableTexts,
	textsIn,
	themeFile,
	word,
	writeDocx,
} from "./support.ts";
import { builtIn, fontsAt, madeTheme, otherTheme } from "./support-styles.ts";

const THEME_MANAGER = "application/vnd.openxmlformats-officedocument.themeManager+xml";
const themeOf = (tool: Press) => tool.state().document.theme;

test("press.theme-files.thmx", async () => {
	const values = random("press.theme-files.thmx");
	const report = makeDocument(values);
	const theme = madeTheme(values);
	const file = { name: `${theme.name.toLowerCase()}.thmx`, bytes: themeFile(theme) };
	const tool = await openFile(report.file);
	await tool.run("design.browse-themes", { files: [file] });
	expect(themeOf(tool).colours.accent1).toBe(theme.colours.accent1);
	for (const number of [2, 4, 6]) expect(fontsAt(tool, number)).toEqual([theme.heading]);
	for (const number of [3, 5, 10]) expect(fontsAt(tool, number)).toEqual([theme.body]);
	expect(textsIn(tool)).toEqual(report.paragraphs.map((paragraph) => paragraph.text));
	expect(stylesIn(tool)).toEqual(report.paragraphs.map((paragraph) => paragraph.style));
	expect((await saveDocx(tool)).theme?.name).toBe(theme.name);
});

test("press.theme-files.document", async () => {
	const values = random("press.theme-files.document");
	const report = makeDocument(values);
	const theme = madeTheme(values);
	const template = {
		name: `${word(values).toLowerCase()}.dotx`,
		bytes: writeDocx({ kind: "dotx", theme, blocks: [`${word(values)},`, `${word(values)},`] }),
	};
	const tool = await openFile(report.file);
	await tool.run("design.browse-themes", { files: [template] });
	expect(themeOf(tool).name).toBe(theme.name);
	expect(themeOf(tool).colours.accent1).toBe(theme.colours.accent1);
	expect(textsIn(tool)).toEqual(report.paragraphs.map((paragraph) => paragraph.text));
	expect(tableCount(tool)).toBe(1);
	expect(tableTexts(tableAt(tool, 1))).toEqual(report.table);
});

test("press.theme-files.not-a-theme", async () => {
	const values = random("press.theme-files.not-a-theme");
	const report = makeDocument(values);
	const notes = {
		name: `${word(values).toLowerCase()}.txt`,
		bytes: new TextEncoder().encode(`${word(values)} ${word(values)}\n${word(values)}`),
	};
	const tool = await openFile(report.file);
	expect(await problemAfter(tool, () => tool.run("design.browse-themes", { files: [notes] }))).toBe(
		`${notes.name} holds no theme.`,
	);
	expect(themeOf(tool)).toMatchObject({
		name: "Openware",
		colours: builtIn("Openware").colours,
	});
});

test("press.theme-files.save", async () => {
	const values = random("press.theme-files.save");
	const report = makeDocument(values);
	const [colours, fonts] = [otherTheme(values), otherTheme(values)];
	const name = word(values);
	const tool = await openFile(report.file);
	await tool.run("design.colours", { scheme: colours.name });
	await tool.run("design.fonts", { scheme: fonts.name });
	const file = await tool.save({ format: "thmx", name });
	expect(file.name).toBe(`${name}.thmx`);
	const pack = openPackage(file.bytes);
	const manager = pack.related("", "officeDocument") ?? "";
	expect(pack.contentType(manager)).toBe(THEME_MANAGER);
	const theme = readTheme(pack, pack.related(manager, "theme") ?? "");
	expect(theme.colours.accent1).toBe(colours.colours.accent1.slice(1));
	expect(theme.fonts.major).toBe(fonts.heading);
	await tool.run("file.new", { unsaved: "discard" });
	expect(themeOf(tool).colours.accent1).toBe(builtIn("Openware").colours.accent1);
	await tool.run("design.browse-themes", { files: [file] });
	expect(themeOf(tool).colours).toMatchObject(colours.colours);
	expect(themeOf(tool).fonts).toMatchObject({ heading: fonts.heading, body: fonts.body });
});

test("press.theme-files.reset", async () => {
	const values = random("press.theme-files.reset");
	const report = makeDocument(values);
	const [theme, other] = [madeTheme(values), otherTheme(values)];
	const template = {
		name: `${word(values).toLowerCase()}.dotx`,
		bytes: writeDocx({ kind: "dotx", theme, blocks: [`${word(values)},`] }),
	};
	const tool = await openFile(report.file);
	await tool.run("file.new-from-template", { files: [template] });
	await tool.run("design.theme", { theme: other.name });
	expect(themeOf(tool).name).toBe(other.name);
	await tool.run("design.reset-theme");
	expect(themeOf(tool).name).toBe(theme.name);
	expect(themeOf(tool).colours).toMatchObject(theme.colours);
	await tool.open([report.file]);
	await tool.run("design.theme", { theme: other.name });
	await tool.run("design.reset-theme");
	expect(themeOf(tool)).toMatchObject({
		name: "Openware",
		colours: builtIn("Openware").colours,
	});
});

test("press.theme-files.default", async () => {
	const values = random("press.theme-files.default");
	const report = makeDocument(values);
	const theme = otherTheme(values);
	const tool = await openFile(report.file);
	await tool.run("design.theme", { theme: theme.name });
	await tool.run("design.paragraph-spacing", { preset: "double" });
	const { document, body, undo } = tool.state();
	await tool.run("design.set-as-default");
	expect(tool.state()).toMatchObject({ document, body, undo });
	await tool.run("file.new", { unsaved: "discard" });
	expect(textsIn(tool)).toEqual([""]);
	expect(themeOf(tool).name).toBe(theme.name);
	const { spacing, mark } = paragraphAt(tool, 1);
	expectNear(spacing.line.value, 2, TOLERANCE.lines, "the line spacing");
	expectNear(spacing.after, 8, TOLERANCE.length, "the space after");
	expect(mark.font).toBe(theme.body);
});
