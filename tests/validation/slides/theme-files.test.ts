import { expect, test } from "vitest";
import {
	fixture,
	makeDeck,
	objectNamed,
	openFile,
	openPackage,
	paragraphsOf,
	problemAfter,
	random,
	readTheme,
	savePptx,
	slideNames,
	TEAL,
	textOf,
	themeOf,
	word,
	writePptx,
} from "./support.ts";
import {
	builtIn,
	fillOf,
	layoutEntries,
	madeTheme,
	masterParts,
	otherTheme,
	runFonts,
} from "./support-design.ts";

const LAYOUTS = ["Title Slide", "Title and Content", "Title Only"];
const THEME_MANAGER = "application/vnd.openxmlformats-officedocument.themeManager+xml";

test("slides.theme-files.thmx", async () => {
	const values = random("slides.theme-files.thmx");
	const deck = makeDeck(values);
	const [box] = deck.shapes;
	const tool = await openFile(deck.file);
	await tool.run("design.browse-themes", { files: [fixture("theme.thmx")] });
	expect(fillOf(tool, box?.name ?? "", 3)).toBe(TEAL.colours.accent1);
	expect(runFonts(objectNamed(tool, "Title 1", 1))).toEqual([TEAL.heading]);
	expect(runFonts(objectNamed(tool, "Subtitle 2", 1))).toEqual([TEAL.body]);
	expect(tool.state().slides.map((slide) => slide.layout)).toEqual(LAYOUTS);
	expect(slideNames(tool)).toEqual(deck.titles);
	expect(textOf(objectNamed(tool, "Subtitle 2", 1))).toBe(deck.subtitle);
	expect(paragraphsOf(objectNamed(tool, "Content Placeholder 2", 2))).toEqual(deck.points);
	const pptx = await savePptx(tool);
	expect(pptx.slides.map((slide) => pptx.masters[slide.master - 1]?.theme.name)).toEqual([
		"Teal",
		"Teal",
		"Teal",
	]);
});

test("slides.theme-files.template", async () => {
	const values = random("slides.theme-files.template");
	const deck = makeDeck(values);
	const [box] = deck.shapes;
	const theme = madeTheme(values, deck.titles);
	const title = word(values, [...deck.titles, theme.name]);
	const template = {
		name: `${word(values, [title]).toLowerCase()}.potx`,
		bytes: writePptx({
			kind: "potx",
			theme,
			slides: [{ layout: "Title Slide", text: [[title], []] }],
		}),
	};
	const tool = await openFile(deck.file);
	await tool.run("design.browse-themes", { files: [template] });
	const { slides } = tool.state();
	expect(slides.map((slide) => slide.master)).toEqual(slides.map(() => slides[0]?.master));
	expect([1, 2, 3].map((position) => themeOf(tool, position).name)).toEqual([
		theme.name,
		theme.name,
		theme.name,
	]);
	expect(fillOf(tool, box?.name ?? "", 3)).toBe(theme.colours.accent1);
	expect(slides.map((slide) => slide.layout)).toEqual(LAYOUTS);
	expect(slideNames(tool)).toEqual(deck.titles);
});

test("slides.theme-files.not-a-theme", async () => {
	const values = random("slides.theme-files.not-a-theme");
	const deck = makeDeck(values);
	const [box] = deck.shapes;
	const notes = {
		name: `${word(values, deck.titles).toLowerCase()}.txt`,
		bytes: new TextEncoder().encode(`${word(values)} ${word(values)}, not a theme.\n`),
	};
	const tool = await openFile(deck.file);
	const problem = await problemAfter(tool, () =>
		tool.run("design.browse-themes", { files: [notes] }),
	);
	expect(problem).toContain(notes.name);
	expect([1, 2, 3].map((position) => themeOf(tool, position).name)).toEqual([
		"Openware",
		"Openware",
		"Openware",
	]);
	expect(fillOf(tool, box?.name ?? "", 3)).toBe(builtIn("Openware").colours.accent1);
});

test("slides.theme-files.save", async () => {
	const values = random("slides.theme-files.save");
	const deck = makeDeck(values);
	const colours = otherTheme(values, "Openware");
	const fonts = otherTheme(values, "Openware");
	const name = word(values, deck.titles);
	const tool = await openFile(deck.file);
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
	const [master] = masterParts(pack);
	expect(master, "the theme file's slide master").toBeDefined();
	expect(layoutEntries(pack.xml(master ?? ""))).toHaveLength(11);
	await tool.run("file.new", { unsaved: "discard" });
	await tool.run("design.browse-themes", { files: [file] });
	const title = objectNamed(tool, "Title 1", 1);
	expect(title.text?.paragraphs[0]?.end.font).toBe(fonts.heading);
});
