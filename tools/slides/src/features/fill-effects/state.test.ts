// @vitest-environment node
import { PDFDocument, PDFName, PDFStream } from "pdf-lib";
import { beforeEach, describe, expect, it } from "vitest";
import { createSession } from "../../headless.ts";
import { PATTERN_PRESETS } from "../../model/pattern-fill.ts";
import { TEXTURE_NAMES, textureFile } from "../../model/textures.ts";
import { shapeFill } from "./state.ts";

const {
	addStop,
	changeStop,
	changeStopColour,
	currentGradient,
	fillWithPattern,
	layoutShown,
	patternShown,
	removeStop,
	selectedStop,
	selectedStopHex,
	setChosenStop,
} = shapeFill;

let tool: ReturnType<typeof createSession>;

beforeEach(async () => {
	tool = createSession();
	await tool.run("file.new");
	await tool.run("object.select", { objects: ["Title 1"] });
	await tool.run("shape.fill", { colour: "Accent 2" });
	setChosenStop(0);
});

const fill = () => tool.state().slides[0]?.objects[0]?.fill;
const picture = () => ({ name: "paper.png", bytes: textureFile("Parchment") });

/** The kinds of patterns and shadings that the only page of the exported PDF is painted with. */
async function pdfPaints(): Promise<string[]> {
	const { bytes } = await tool.save({ format: "pdf" });
	const pdf = await PDFDocument.load(bytes, { updateMetadata: false });
	const objects = pdf.context.enumerateIndirectObjects().map(([, object]) => object);
	const written = objects.map((object) =>
		String(object instanceof PDFStream ? object.dict : object),
	);
	return [PDFName.of("PatternType"), PDFName.of("ShadingType")].flatMap((name) =>
		written.some((text) => text.includes(String(name))) ? [name.decodeText()] : [],
	);
}

describe("gradients", () => {
	it("runs variations of the fill's colour and goes back to that colour", async () => {
		await tool.run("shape.fill-gradient", { variation: "Linear Up", dark: true });
		expect(currentGradient()).toMatchObject({ type: "linear", angle: 270 });
		expect(currentGradient()?.stops[0]).toMatchObject({ colour: "Accent 2", brightness: 0 });
		expect(currentGradient()?.stops[1]?.brightness).toBeLessThan(0);
		await tool.run("shape.fill-gradient", { variation: "No Gradient" });
		expect(fill()?.colour?.theme).toBe("Accent 2");
	});

	it("keeps the settings that are left out, in the file too", async () => {
		await tool.run("shape.gradient", { preset: "Medium Gradient - Accent 4" });
		const { stops } = currentGradient() ?? {};
		await tool.run("shape.gradient", { type: "rectangular", direction: "bottom-right" });
		await tool.run("shape.gradient", { rotateWithShape: false });
		const changed = currentGradient();
		expect(changed).toMatchObject({
			type: "rectangular",
			direction: "bottom-right",
			angle: null,
			rotateWithShape: false,
			stops,
		});
		await tool.open([await tool.save()]);
		await tool.run("object.select", { objects: ["Title 1"] });
		expect(currentGradient()).toEqual(changed);
	});

	it("changes, adds and removes the chosen stop", async () => {
		await tool.run("shape.gradient");
		addStop(tool);
		expect(selectedStop()).toBe(1);
		expect(currentGradient()?.stops.map(({ position }) => position)).toEqual([0, 50, 100]);
		changeStopColour(tool, { colour: "#112233", transparency: 20 });
		expect(selectedStopHex()).toBe("#112233");
		changeStop(tool, { brightness: 40 });
		expect(currentGradient()?.stops[1]).toMatchObject({
			colour: "#112233",
			transparency: 20,
			brightness: 40,
		});
		removeStop(tool);
		expect(currentGradient()?.stops).toHaveLength(2);
	});
});

describe("pictures and textures", () => {
	it("fills with every texture, and with a picture that is stretched or tiled", async () => {
		for (const texture of TEXTURE_NAMES) {
			await tool.run("shape.fill-texture", { texture });
			expect(layoutShown()?.tile, texture).not.toBeNull();
		}
		await tool.run("shape.fill-picture", { files: [picture()], transparency: 25 });
		expect(layoutShown()).toMatchObject({ tile: null, transparency: 25 });
		await tool.run("shape.fill-picture", { scaleX: 50, mirror: "xy", tile: true });
		expect(layoutShown()?.tile).toMatchObject({ scaleX: 50, scaleY: 100, mirror: "xy" });
		expect(layoutShown()?.transparency).toBe(25);
	});
});

describe("patterns", () => {
	it("keeps the colours of a pattern as another is chosen", async () => {
		await tool.run("shape.fill-pattern");
		expect(patternShown()?.preset).toBe("pct5");
		fillWithPattern(tool, { foreground: "#AA0000" });
		fillWithPattern(tool, { background: "Accent 3" });
		fillWithPattern(tool, { pattern: "Small checker board" });
		expect(patternShown()).toMatchObject({
			preset: "smCheck",
			foreground: { hex: "#AA0000" },
			background: { theme: "Accent 3" },
		});
		expect(PATTERN_PRESETS).toHaveLength(48);
	});
});

it("draws the fills in a PDF", async () => {
	expect(await pdfPaints()).toEqual([]);
	await tool.run("shape.fill-pattern");
	expect(await pdfPaints()).toContain("PatternType");
	await tool.run("shape.fill-texture", { texture: "Cork" });
	expect(await pdfPaints()).toContain("PatternType");
	await tool.run("shape.gradient", { type: "rectangular" });
	expect(await pdfPaints()).toContain("ShadingType");
});

it("answers bad arguments with a problem and changes nothing", async () => {
	const { problem: _, ...before } = tool.state();
	const stop = { position: 0, colour: "Red" };
	const calls: [string, Record<string, unknown>][] = [
		["shape.fill-gradient", {}],
		["shape.fill-gradient", { variation: "toString" }],
		["shape.fill-gradient", { variation: "Linear Up", dark: "yes" }],
		["shape.gradient", { preset: "Light Gradient - Accent 7" }],
		["shape.gradient", { type: "spiral" }],
		["shape.gradient", { angle: 360 }],
		["shape.gradient", { angle: Number.NaN }],
		["shape.gradient", { stops: "Red" }],
		["shape.gradient", { stops: [stop] }],
		["shape.gradient", { stops: [stop, null] }],
		["shape.gradient", { stops: [stop, { ...stop, position: 101 }] }],
		["shape.gradient", { stops: [stop, { ...stop, brightness: -101 }] }],
		["shape.gradient", { stops: Array.from({ length: 1000 }, () => stop) }],
		["shape.fill-picture", {}],
		["shape.fill-picture", { tile: true }],
		["shape.fill-picture", { files: [] }],
		["shape.fill-picture", { files: [{ name: "a.png", bytes: new Uint8Array(9) }] }],
		["shape.fill-picture", { files: [picture()], scaleX: 0 }],
		["shape.fill-picture", { files: [picture()], offsetX: 1e12 }],
		["shape.fill-picture", { files: [picture()], transparency: -1 }],
		["shape.fill-texture", {}],
		["shape.fill-texture", { texture: "toString" }],
		["shape.fill-pattern", { pattern: "pct5" }],
		["shape.fill-pattern", { foreground: 7 }],
	];
	for (const [command, args] of calls) {
		const name = `${command} ${JSON.stringify(args).slice(0, 90)}`;
		await expect(tool.run(command, args), name).rejects.toThrow();
		const { problem, ...after } = tool.state();
		expect(problem, name).toBeTruthy();
		expect(after, name).toEqual(before);
	}
});
