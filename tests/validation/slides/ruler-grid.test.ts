import { expect, test } from "vitest";
import {
	dialogSettings,
	expectFrame,
	expectNear,
	find,
	findAll,
	numberAt,
	numbers,
	objectNamed,
	openFixture,
	type Pptx,
	random,
	type Slides,
	savePptx,
	TOLERANCE,
} from "./support.ts";
import { viewProperties } from "./support-design.ts";

const SPACINGS = [
	"8 grids per cm",
	"6 grids per cm",
	"5 grids per cm",
	"4 grids per cm",
	"3 grids per cm",
	"2 grids per cm",
	"1 cm",
	"2 cm",
	"3 cm",
	"4 cm",
	"5 cm",
];

/** The state's guides as [orientation, position], vertical ones first. */
function guidesOf(tool: Slides): [string, number][] {
	return tool
		.state()
		.presentation.drawingGuides.map((guide): [string, number] => [
			guide.orientation,
			guide.position,
		])
		.sort(([a], [b]) => b.localeCompare(a));
}

/** The saved p:guideLst as [orient, pos], vertical ones first; orient is vert when left out. */
function savedGuides(pptx: Pptx): [string, number | undefined][] {
	const list = find(viewProperties(pptx), "p:slideViewPr/p:cSldViewPr/p:guideLst");
	return findAll(list, "p:guide")
		.map((guide): [string, number | undefined] => [
			guide.attributes.orient ?? "vert",
			numberAt(guide, "pos"),
		])
		.sort(([a], [b]) => b.localeCompare(a));
}

/** The saved p:cSldViewPr, which holds snapToGrid and showGuides. */
function slideViewOf(pptx: Pptx) {
	return find(viewProperties(pptx), "p:slideViewPr/p:cSldViewPr");
}

test("slides.ruler-grid.ruler", async () => {
	const tool = await openFixture("deck.pptx");
	await tool.run("view.ruler");
	expect(tool.state().ruler).toBe(true);
	await tool.run("view.ruler");
	expect(tool.state().ruler).toBe(false);
});

test("slides.ruler-grid.guides", async () => {
	const tool = await openFixture("deck.pptx");
	await tool.run("view.guides");
	expect(tool.state().guides).toBe(true);
	expect(guidesOf(tool)).toEqual([
		["vertical", 480],
		["horizontal", 270],
	]);
	const pptx = await savePptx(tool);
	expect(slideViewOf(pptx)?.attributes.showGuides).toBe("1");
	expect(savedGuides(pptx)).toEqual([
		["vert", 3840],
		["horz", 2160],
	]);
});

test("slides.ruler-grid.edit-guides", async () => {
	const values = random("slides.ruler-grid.edit-guides");
	const added = values.int(20, 440);
	const moved = values.pick(numbers(20, 940).filter((each) => ![added, 480].includes(each)));
	const tool = await openFixture("deck.pptx");
	await tool.run("view.guides", { on: true });
	await tool.run("view.add-guide", { orientation: "vertical", at: added });
	await tool.run("view.move-guide", { orientation: "vertical", from: added, to: moved });
	await tool.run("view.delete-guide", { orientation: "vertical", at: 480 });
	expect(guidesOf(tool)).toEqual([
		["vertical", moved],
		["horizontal", 270],
	]);
	const pptx = await savePptx(tool);
	expect(savedGuides(pptx)).toEqual([
		["vert", moved * 8],
		["horz", 2160],
	]);
});

test("slides.ruler-grid.snap", async () => {
	const values = random("slides.ruler-grid.snap");
	const spacing = values.int(18, 72);
	// Points that are not halfway between two grid lines, so each corner has one nearest line.
	const off = (first: number, last: number) =>
		values.pick(numbers(first, last).filter((each) => (each % spacing) * 2 !== spacing));
	const [x, y] = [off(20, 400), off(20, 250)];
	const [toX, toY] = [off(x + 2 * spacing, x + 400), off(y + 2 * spacing, y + 250)];
	const snap = (point: number) => Math.round(point / spacing) * spacing;
	const tool = await openFixture("deck.pptx");
	await tool.run("slide.select", { slide: 3 });
	await tool.run("view.grid-settings", {
		snapToGrid: true,
		spacing: "Custom",
		customSpacing: spacing,
	});
	const name = String(await tool.run("shape.draw", { shape: "Rectangle", x, y, toX, toY }));
	expectFrame(objectNamed(tool, name, 3), {
		left: snap(x),
		top: snap(y),
		width: snap(toX) - snap(x),
		height: snap(toY) - snap(y),
	});
	const pptx = await savePptx(tool);
	expect(slideViewOf(pptx)?.attributes.snapToGrid).toBe("1");
	const grid = find(viewProperties(pptx), "p:gridSpacing");
	expect([numberAt(grid, "cx"), numberAt(grid, "cy")]).toEqual([
		spacing * 12_700,
		spacing * 12_700,
	]);
});

test("slides.ruler-grid.gridlines", async () => {
	const tool = await openFixture("deck.pptx");
	await tool.run("view.gridlines");
	expect(tool.state().gridlines).toBe(true);
	expect((await dialogSettings(tool, "view.grid-settings")).displayGrid).toBe(true);
	await tool.run("view.gridlines");
	expect(tool.state().gridlines).toBe(false);
});

test("slides.ruler-grid.settings", async () => {
	const values = random("slides.ruler-grid.settings");
	const command = "view.grid-settings";
	const tool = await openFixture("deck.pptx");
	expect(await dialogSettings(tool, command)).toMatchObject({
		snapToGrid: false,
		spacing: "5 grids per cm",
		displayGrid: false,
		displayGuides: false,
		smartGuides: true,
	});
	const changed = {
		snapToGrid: true,
		spacing: values.pick(SPACINGS.filter((each) => each !== "5 grids per cm")),
		displayGrid: true,
		displayGuides: true,
		smartGuides: false,
	};
	expect(await dialogSettings(tool, command, changed)).toMatchObject(changed);
	const centimetre = await dialogSettings(tool, command, { spacing: "1 cm" });
	expectNear(Number(centimetre.customSpacing), 28.35, TOLERANCE.about, "customSpacing");
});
