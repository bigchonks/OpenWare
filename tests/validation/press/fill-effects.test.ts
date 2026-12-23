import { expect, test } from "vitest";
import {
	type Docx,
	expectFrame,
	expectNear,
	find,
	numberAt,
	OPENWARE,
	objectNamed,
	png,
	problemAfter,
	random,
	saveDocx,
	word,
} from "./support.ts";
import {
	colourAt,
	colourName,
	fillName,
	gradientStops,
	lightness,
	openDrawing,
	pngSize,
	RECTANGLE,
	randomHex,
	SHARE,
	savedObject,
} from "./support-shapes.ts";

/** Rectangle 1's own fill in a saved file; throws when it has none. */
function fillOf(docx: Docx) {
	const { fill } = objectNamed(docx, RECTANGLE);
	if (fill === null) throw new Error(`${RECTANGLE} has no fill of its own`);
	return fill;
}

/** A gradient's stops from 0 to 100 %. */
function byPosition(fill: ReturnType<typeof fillOf>) {
	return gradientStops(fill).sort((one, other) => one.position - other.position);
}

/** The picture Rectangle 1's fill embeds: its part's path. */
function pictureOf(docx: Docx): string {
	const id = find(fillOf(docx).xml, "a:blip")?.attributes["r:embed"] ?? "";
	const path = docx.related(docx.main, id);
	if (path === undefined) throw new Error(`The document has no picture for the blip ${id}`);
	return path;
}

test("press.fill-effects.gradient", async () => {
	const { tool } = await openDrawing(random("press.fill-effects.gradient"), RECTANGLE);
	await tool.run("shape.fill-gradient", { variation: "Linear Down" });
	const down = fillOf(await saveDocx(tool));
	expect(down.kind).toBe("gradient");
	expect(numberAt(find(down.xml, "a:lin"), "ang")).toBe(5_400_000);
	const stops = byPosition(down);
	expect(stops.length).toBeGreaterThanOrEqual(2);
	for (const { colour } of stops) expect(colourName(colour)).toBe("accent1");
	const accent = OPENWARE.colours.accent1.slice(1);
	const light = stops.map(({ colour }) => (colour === null ? 0 : lightness(colour, accent)));
	expect(Math.max(...light), "the first stop is the lightest").toBe(light[0]);
	expect(light[0], "the first stop is lighter than the last").toBeGreaterThan(light.at(-1) ?? 1);
	await tool.run("shape.fill-gradient", { variation: "Linear Right" });
	const right = fillOf(await saveDocx(tool));
	expect(right.kind).toBe("gradient");
	const lin = find(right.xml, "a:lin");
	expect(lin, "a linear gradient").toBeDefined();
	expect(numberAt(lin, "ang") ?? 0).toBe(0);
});

test("press.fill-effects.stops", async () => {
	const values = random("press.fill-effects.stops");
	const [accent, transparency] = [values.int(1, 6), values.int(10, 90)];
	const { tool } = await openDrawing(values, RECTANGLE);
	await tool.run("shape.gradient", {
		type: "radial",
		stops: [
			{ position: 0, colour: `Accent ${accent}`, transparency: 0, brightness: 0 },
			{ position: 100, colour: "Background 1", transparency, brightness: 0 },
		],
	});
	const fill = fillOf(await saveDocx(tool));
	expect(fill.kind).toBe("gradient");
	expect(find(fill.xml, "a:path")?.attributes.path).toBe("circle");
	const stops = byPosition(fill);
	expect(stops.map(({ position, colour }) => [position, colourName(colour)])).toEqual([
		[0, `accent${accent}`],
		[100_000, "bg1"],
	]);
	const alpha = stops[1]?.colour?.mods.alpha;
	expectNear(alpha, (100 - transparency) * 1000, SHARE, "the second stop's alpha");
});

test("press.fill-effects.picture", async () => {
	const values = random("press.fill-effects.picture");
	const { tool, rectangle } = await openDrawing(values, RECTANGLE);
	const [width, height] = [values.int(20, 200), values.int(20, 200)];
	const [left, right] = [randomHex(values), randomHex(values)];
	const picture = {
		name: `${word(values).toLowerCase()}.png`,
		bytes: png(width, height, (x) => (x < width / 2 ? left : right)),
	};
	await tool.run("shape.fill-picture", { files: [picture] });
	const docx = await saveDocx(tool);
	const fill = fillOf(docx);
	expect(fill.kind).toBe("picture");
	expect(find(fill.xml, "a:stretch"), "a:stretch").toBeDefined();
	expect(pngSize(docx.bytes(pictureOf(docx)))).toEqual({ width, height });
	expectFrame(objectNamed(tool, RECTANGLE), rectangle);
});

const TEXTURES = [
	...["Papyrus", "Canvas", "Denim", "Woven Mat", "Water Droplets", "Paper Bag", "Fish Fossil"],
	...["Sand", "Green Marble", "White Marble", "Brown Marble", "Granite", "Newsprint"],
	...["Recycled Paper", "Parchment", "Stationery", "Blue Tissue Paper", "Pink Tissue Paper"],
	...["Purple Mesh", "Bouquet", "Cork", "Walnut", "Oak", "Medium Wood"],
];

test("press.fill-effects.texture", async () => {
	const values = random("press.fill-effects.texture");
	const { tool } = await openDrawing(values, RECTANGLE);
	await tool.run("shape.fill-texture", { texture: values.pick(TEXTURES) });
	const docx = await saveDocx(tool);
	const fill = fillOf(docx);
	expect(fill.kind).toBe("picture");
	expect(find(fill.xml, "a:tile"), "a:tile").toBeDefined();
	const path = pictureOf(docx);
	expect(docx.bytes(path).length).toBeGreaterThan(0);
	expect(docx.contentType(path) ?? "").toMatch(/^image\//);
});

const PATTERNS = [
	["10%", "pct10"],
	["25%", "pct25"],
	["50%", "pct50"],
	["75%", "pct75"],
	["90%", "pct90"],
	["Light downward diagonal", "ltDnDiag"],
	["Dark upward diagonal", "dkUpDiag"],
	["Small checker board", "smCheck"],
	["Solid diamond", "solidDmnd"],
] as const;

test("press.fill-effects.pattern", async () => {
	const values = random("press.fill-effects.pattern");
	const [pattern, preset] = values.pick(PATTERNS);
	const foreground = randomHex(values);
	const { tool } = await openDrawing(values, RECTANGLE);
	const saved = async () => {
		const { kind, xml } = fillOf(await saveDocx(tool));
		const colours = ["a:fgClr", "a:bgClr"].map((name) => colourName(colourAt(xml, name)));
		return [kind, xml.attributes.prst, ...colours];
	};
	await tool.run("shape.fill-pattern");
	expect(await saved()).toEqual(["pattern", "pct5", "accent1", "bg1"]);
	await tool.run("shape.fill-pattern", { pattern, foreground });
	expect(await saved()).toEqual(["pattern", preset, foreground, "bg1"]);
});

test("press.fill-effects.not-picture", async () => {
	const values = random("press.fill-effects.not-picture");
	const { tool } = await openDrawing(values, RECTANGLE);
	const notes = {
		name: `${word(values).toLowerCase()}.txt`,
		bytes: new TextEncoder().encode(`${word(values)} ${word(values)}, not a picture.\n`),
	};
	const problem = await problemAfter(tool, () =>
		tool.run("shape.fill-picture", { files: [notes] }),
	);
	expect(problem).toBe(`Press cannot open ${notes.name}. It is not a picture or is damaged.`);
	expect(fillName(tool, RECTANGLE)).toBe("Accent 1");
	const { fill } = await savedObject(tool, RECTANGLE);
	expect([fill?.kind, colourName(fill?.colour)]).toEqual(["solid", "accent1"]);
});
