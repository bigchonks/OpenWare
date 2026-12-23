import { expect, test } from "vitest";
import {
	expectFrame,
	find,
	makeDeck,
	numberAt,
	objectNamed,
	openFile,
	png,
	problemAfter,
	random,
	selectObjects,
	shapeNamed,
	word,
} from "./support.ts";
import {
	colourAt,
	embeddedPicture,
	gradientStops,
	lightness,
	pngSize,
	randomHex,
	savedShape,
	savedSlide,
} from "./support-shapes.ts";

/** A seeded deck shaped like deck.pptx, open with its first shape, the box, selected on slide 3. */
async function withBox(id: string) {
	const values = random(id);
	const deck = makeDeck(values);
	const [box] = deck.shapes;
	if (box === undefined) throw new Error("The deck has a shape");
	const tool = await openFile(deck.file);
	await selectObjects(tool, 3, box.name);
	return { values, tool, box, taken: [...deck.titles, ...deck.shapes.map((shape) => shape.name)] };
}

test("slides.fill-effects.gradient", async () => {
	const { tool, box } = await withBox("slides.fill-effects.gradient");
	await tool.run("shape.fill-gradient", { variation: "Linear Down" });
	const { pptx, slide } = await savedSlide(tool, 3);
	const { fill } = shapeNamed(slide, box.name);
	expect(fill?.kind).toBe("gradient");
	expect(numberAt(find(fill?.xml, "a:lin"), "ang") ?? 0).toBe(5_400_000);
	const stops = fill === null ? [] : gradientStops(fill);
	expect(stops.length).toBeGreaterThanOrEqual(2);
	for (const { colour } of stops)
		expect([colour?.kind, colour?.value]).toEqual(["scheme", "accent1"]);
	const accent = pptx.masters[0]?.theme.colours.accent1 ?? "";
	const light = stops.map(({ colour }) => (colour === null ? 0 : lightness(colour, accent)));
	expect(Math.max(...light), "the first stop is the lightest").toBe(light[0]);
	expect(light[0], "the first stop is lighter than the last").toBeGreaterThan(light.at(-1) ?? 1);
	await tool.run("shape.fill-gradient", { variation: "Linear Right" });
	const right = (await savedShape(tool, 3, box.name)).fill;
	expect(right?.kind).toBe("gradient");
	const lin = find(right?.xml, "a:lin");
	expect(lin, "a linear gradient").toBeDefined();
	expect(numberAt(lin, "ang") ?? 0).toBe(0);
});

test("slides.fill-effects.stops", async () => {
	const { values, tool, box } = await withBox("slides.fill-effects.stops");
	const accent = values.int(1, 6);
	const transparency = values.int(10, 90);
	await tool.run("shape.gradient", {
		type: "radial",
		stops: [
			{ position: 0, colour: `Accent ${accent}`, transparency: 0, brightness: 0 },
			{ position: 100, colour: "Background 1", transparency, brightness: 0 },
		],
	});
	const { fill } = await savedShape(tool, 3, box.name);
	expect(fill?.kind).toBe("gradient");
	expect(find(fill?.xml, "a:path")?.attributes.path).toBe("circle");
	const stops = fill === null ? [] : gradientStops(fill);
	expect(stops.map(({ position, colour }) => [position, colour?.kind, colour?.value])).toEqual([
		[0, "scheme", `accent${accent}`],
		[100_000, "scheme", "bg1"],
	]);
	expect(stops[1]?.colour?.mods.alpha).toBe((100 - transparency) * 1000);
});

test("slides.fill-effects.picture", async () => {
	const { values, tool, box, taken } = await withBox("slides.fill-effects.picture");
	const [width, height] = [values.int(20, 200), values.int(20, 200)];
	const [left, right] = [randomHex(values), randomHex(values)];
	const picture = {
		name: `${word(values, taken).toLowerCase()}.png`,
		bytes: png(width, height, (x) => (x < width / 2 ? left : right)),
	};
	await tool.run("shape.fill-picture", { files: [picture] });
	const { pptx, slide } = await savedSlide(tool, 3);
	const saved = shapeNamed(slide, box.name);
	expect(saved.fill?.kind).toBe("picture");
	expect(find(saved.fill?.xml, "a:stretch"), "a:stretch").toBeDefined();
	const embedded = saved.fill === null ? undefined : embeddedPicture(pptx, slide, saved.fill);
	expect(pngSize(embedded?.bytes ?? new Uint8Array())).toEqual({ width, height });
	expectFrame(saved, box);
});

const TEXTURES = [
	"Papyrus",
	"Canvas",
	"Denim",
	"Woven Mat",
	"Water Droplets",
	"Paper Bag",
	"Fish Fossil",
	"Sand",
	"Green Marble",
	"White Marble",
	"Brown Marble",
	"Granite",
	"Newsprint",
	"Recycled Paper",
	"Parchment",
	"Stationery",
	"Blue Tissue Paper",
	"Pink Tissue Paper",
	"Purple Mesh",
	"Bouquet",
	"Cork",
	"Walnut",
	"Oak",
	"Medium Wood",
];

test("slides.fill-effects.texture", async () => {
	const { values, tool, box } = await withBox("slides.fill-effects.texture");
	await tool.run("shape.fill-texture", { texture: values.pick(TEXTURES) });
	const { pptx, slide } = await savedSlide(tool, 3);
	const { fill } = shapeNamed(slide, box.name);
	expect(fill?.kind).toBe("picture");
	expect(find(fill?.xml, "a:tile"), "a:tile").toBeDefined();
	const embedded = fill === null ? undefined : embeddedPicture(pptx, slide, fill);
	expect(embedded?.bytes.length ?? 0).toBeGreaterThan(0);
	expect(pptx.contentType(embedded?.path ?? "") ?? "").toMatch(/^image\//);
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

test("slides.fill-effects.pattern", async () => {
	const { values, tool, box } = await withBox("slides.fill-effects.pattern");
	const [pattern, preset] = values.pick(PATTERNS);
	const foreground = randomHex(values);
	await tool.run("shape.fill-pattern", { pattern: "5%" });
	const first = (await savedShape(tool, 3, box.name)).fill;
	expect(first?.kind).toBe("pattern");
	expect(first?.xml.attributes.prst).toBe("pct5");
	expect(colourAt(first?.xml, "a:fgClr")?.value).toBe("accent1");
	expect(colourAt(first?.xml, "a:bgClr")?.value).toBe("bg1");
	await tool.run("shape.fill-pattern", { pattern, foreground });
	const last = (await savedShape(tool, 3, box.name)).fill;
	expect(last?.xml.attributes.prst).toBe(preset);
	const fg = colourAt(last?.xml, "a:fgClr");
	expect([fg?.kind, fg?.value]).toEqual(["rgb", foreground.slice(1)]);
	expect(colourAt(last?.xml, "a:bgClr")?.value).toBe("bg1");
});

test("slides.fill-effects.not-picture", async () => {
	const { values, tool, box, taken } = await withBox("slides.fill-effects.not-picture");
	const notes = {
		name: `${word(values, taken).toLowerCase()}.txt`,
		bytes: new TextEncoder().encode(`${word(values)} ${word(values)}, not a picture.\n`),
	};
	const problem = await problemAfter(tool, () =>
		tool.run("shape.fill-picture", { files: [notes] }),
	);
	expect(problem).toContain(notes.name);
	const { fill } = objectNamed(tool, box.name, 3);
	expect([fill.kind, fill.colour?.theme]).toEqual(["solid", "Accent 1"]);
});
