import { expect, test } from "vitest";
import {
	find,
	makeDeck,
	objectNamed,
	openFile,
	openFixture,
	paragraphsOf,
	random,
	savePptx,
	selectObjects,
	selectSlides,
	slideNames,
	textOf,
	themeOf,
} from "./support.ts";
import {
	accents,
	backgrounds,
	builtIn,
	FONTS,
	fillOf,
	hex,
	otherTheme,
	runColours,
	runFonts,
	schemeOf,
} from "./support-design.ts";

const LAYOUTS = ["Title Slide", "Title and Content", "Title Only"];

test("slides.themes.apply", async () => {
	const values = random("slides.themes.apply");
	const deck = makeDeck(values);
	const [box] = deck.shapes;
	const theme = otherTheme(values, "Openware");
	const tool = await openFile(deck.file);
	await tool.run("design.theme", { theme: theme.name });
	expect(tool.state().slides.map((slide) => slide.layout)).toEqual(LAYOUTS);
	expect(slideNames(tool)).toEqual(deck.titles);
	expect(textOf(objectNamed(tool, "Subtitle 2", 1))).toBe(deck.subtitle);
	expect(paragraphsOf(objectNamed(tool, "Content Placeholder 2", 2))).toEqual(deck.points);
	expect(textOf(objectNamed(tool, box?.name ?? "", 3))).toBe(box?.text);
	expect(fillOf(tool, box?.name ?? "", 3)).toBe(theme.colours.accent1);
	const pptx = await savePptx(tool);
	expect(pptx.masters).toHaveLength(1);
	const saved = pptx.masters[0]?.theme;
	expect(saved?.name).toBe(theme.name);
	expect(saved?.colours.accent1).toBe(theme.colours.accent1.slice(1));
	expect(saved?.fonts).toMatchObject({ major: theme.heading, minor: theme.body });
});

test("slides.themes.own-formatting", async () => {
	const values = random("slides.themes.own-formatting");
	const deck = makeDeck(values);
	const [box, circle] = deck.shapes;
	const colour = hex(values);
	const font = values.pick(FONTS.filter((each) => !["Inter", "Roboto"].includes(each)));
	const night = builtIn("Night");
	const tool = await openFile(deck.file);
	await selectObjects(tool, 3, circle?.name ?? "");
	await tool.run("shape.fill", { colour });
	await selectObjects(tool, 1, "Title 1");
	await tool.run("text.font", { font });
	await tool.run("design.theme", { theme: "Night" });
	expect(fillOf(tool, circle?.name ?? "", 3)).toBe(colour);
	expect(runFonts(objectNamed(tool, "Title 1", 1))).toEqual([font]);
	expect(fillOf(tool, box?.name ?? "", 3)).toBe(night.colours.accent1);
	expect(backgrounds(tool)).toEqual([1, 2, 3].map(() => night.colours.dark1));
	expect(runColours(objectNamed(tool, "Title 1", 2))).toEqual([night.colours.light1]);
});

test("slides.themes.selected", async () => {
	const values = random("slides.themes.selected");
	const deck = makeDeck(values);
	const [box] = deck.shapes;
	const theme = otherTheme(values, "Openware");
	const tool = await openFile(deck.file);
	await selectSlides(tool, 2, 3);
	await tool.run("design.theme", { theme: theme.name, slides: "selected" });
	expect(tool.state().slides.map((slide) => slide.master)).toEqual([1, 2, 2]);
	expect([1, 2, 3].map((position) => themeOf(tool, position).name)).toEqual([
		"Openware",
		theme.name,
		theme.name,
	]);
	expect(fillOf(tool, box?.name ?? "", 3)).toBe(theme.colours.accent1);
	await tool.run("slide.select", { slide: 3 });
	expect(themeOf(tool).name).toBe(theme.name);
	const pptx = await savePptx(tool);
	expect(pptx.masters).toHaveLength(2);
});

test("slides.themes.variant-dark", async () => {
	const values = random("slides.themes.variant-dark");
	const deck = makeDeck(values);
	const [box] = deck.shapes;
	const openware = builtIn("Openware");
	const tool = await openFile(deck.file);
	await tool.run("design.variant", { variant: 2 });
	expect(backgrounds(tool)).toEqual([1, 2, 3].map(() => openware.colours.dark1));
	expect(runColours(objectNamed(tool, "Title 1", 1))).toEqual([openware.colours.light1]);
	expect(fillOf(tool, box?.name ?? "", 3)).toBe(openware.colours.accent1);
	const pptx = await savePptx(tool);
	expect(pptx.masters).toHaveLength(1);
	const master = pptx.masters[0];
	expect(find(master?.xml, "p:clrMap")?.attributes).toMatchObject({ bg1: "dk1", tx1: "lt1" });
	expect(master?.theme.colours).toMatchObject(schemeOf(openware.colours));
});

test("slides.themes.variant-accents", async () => {
	const values = random("slides.themes.variant-accents");
	const deck = makeDeck(values, { shapes: values.int(2, 6) });
	const theme = accents(builtIn("Openware").colours);
	const tool = await openFile(deck.file);
	await tool.run("design.variant", { variant: 3 });
	// The made shapes are filled Accent 1, Accent 2 and so on: each now shows the next accent.
	expect(deck.shapes.map((shape) => fillOf(tool, shape.name, 3))).toEqual(
		deck.shapes.map((_, index) => theme[(index + 1) % 6]),
	);
	const pptx = await savePptx(tool);
	const saved = pptx.masters[0]?.theme.colours;
	expect(saved?.accent1).toBe(theme[1]?.slice(1));
	expect(saved?.accent6).toBe(theme[0]?.slice(1));
});

test("slides.themes.unavailable", async () => {
	const tool = await openFixture("deck.pptx");
	await tool.run("view.notes-page");
	expect(tool.state().disabled).toEqual(expect.arrayContaining(["design.theme", "design.variant"]));
	await tool.run("design.theme", { theme: "Harbor" }).catch(() => undefined);
	expect([1, 2, 3].map((position) => themeOf(tool, position).name)).toEqual([
		"Openware",
		"Openware",
		"Openware",
	]);
});
