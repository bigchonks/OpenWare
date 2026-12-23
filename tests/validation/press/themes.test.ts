import { expect, test } from "vitest";
import {
	makeDocument,
	makeShapes,
	objectNamed,
	openFile,
	type Press,
	paragraphsIn,
	problemAfter,
	random,
	saveDocx,
	textOf,
	word,
	writeDocx,
} from "./support.ts";
import { builtIn, fontsAt, otherTheme, randomHex, twoFonts } from "./support-styles.ts";

const fillOf = (tool: Press, name: string) => objectNamed(tool, name).fill.colour?.hex;

test("press.themes.apply", async () => {
	const values = random("press.themes.apply");
	const shapes = makeShapes(values);
	const theme = otherTheme(values);
	const tool = await openFile(shapes.file);
	await tool.run("design.theme", { theme: theme.name });
	expect(fillOf(tool, "Rectangle 1")).toBe(theme.colours.accent1);
	expect(fillOf(tool, "Oval 2")).toBe(theme.colours.accent2);
	expect(fontsAt(tool, 1)).toEqual([theme.body]);
	const saved = (await saveDocx(tool)).theme;
	expect(saved?.name).toBe(theme.name);
	expect(saved?.colours.accent1).toBe(theme.colours.accent1.slice(1));
	expect(saved?.fonts).toMatchObject({ major: theme.heading, minor: theme.body });
});

test("press.themes.text", async () => {
	const values = random("press.themes.text");
	const report = makeDocument(values);
	const theme = otherTheme(values, "Night", "Prism");
	const tool = await openFile(report.file);
	const looks = () =>
		paragraphsIn(tool).map((paragraph) => ({
			style: paragraph.style,
			spacing: paragraph.spacing,
			sizes: [...new Set(paragraph.runs.map((run) => run.size))],
			text: textOf(paragraph),
		}));
	const before = looks();
	await tool.run("design.theme", { theme: theme.name });
	for (const number of [1, 2, 4]) expect(fontsAt(tool, number)).toEqual([theme.heading]);
	for (const number of [3, 5]) expect(fontsAt(tool, number)).toEqual([theme.body]);
	expect(looks()).toEqual(before);
	expect(looks()[1]).toMatchObject({ style: "Heading 1", sizes: [20] });
	expect(tool.state().document.theme.name).toBe(theme.name);
});

test("press.themes.own-formatting", async () => {
	const values = random("press.themes.own-formatting");
	const shapes = makeShapes(values);
	const night = builtIn("Night");
	const colour = randomHex(values);
	const [font] = twoFonts(values, night.body);
	const objects = shapes.objects.map((object) => ({
		object: object.name === "Oval 2" ? { ...object, fill: colour } : object,
	}));
	const blocks = [{ text: [...objects, { text: shapes.paragraph(1).text, font }] }];
	const tool = await openFile({ name: shapes.file.name, bytes: writeDocx({ blocks }) });
	await tool.run("design.theme", { theme: "Night" });
	expect(fillOf(tool, "Oval 2")).toBe(colour);
	expect(fontsAt(tool, 1)).toEqual([font]);
	expect(fillOf(tool, "Rectangle 1")).toBe(night.colours.accent1);
	const { document } = tool.state();
	expect(document.theme.colours.dark1).toBe(night.colours.dark1);
	expect(document.pageFill).toBeNull();
});

test("press.themes.undo", async () => {
	const values = random("press.themes.undo");
	const report = makeDocument(values);
	const theme = otherTheme(values);
	const unknown = word(values);
	const tool = await openFile(report.file);
	await tool.run("design.theme", { theme: theme.name });
	expect(await problemAfter(tool, () => tool.run("design.theme", { theme: unknown }))).toBe(
		`There is no theme named ${unknown}.`,
	);
	expect(tool.state().document.theme.name).toBe(theme.name);
	expect(tool.state().undo).toHaveLength(1);
	await tool.run("edit.undo");
	expect(tool.state().document.theme).toMatchObject({
		name: "Openware",
		colours: builtIn("Openware").colours,
	});
	expect(fontsAt(tool, 2)).toEqual(["Inter"]);
});
