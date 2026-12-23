import { expect, test } from "vitest";
import {
	dialogSettings,
	find,
	numberAt,
	openFixture,
	type PptxShape,
	random,
	type Slides,
	savePptx,
	selectObjects,
	shapeNamed,
	TOLERANCE,
	type XmlElement,
} from "./support.ts";
import {
	ANGLE,
	EMU,
	EMU_PER_POINT,
	expectAttribute,
	expectScheme,
	expectSettings,
	numberIn,
} from "./support-arrange.ts";

// Bevel and camera presets are the tool's own whatever the shape, so these tests keep deck.pptx's
// Box; the angles, depth and colour typed into the pane are drawn from the run's seed.

async function savedBox(tool: Slides): Promise<PptxShape> {
	const slide = (await savePptx(tool)).slides[2];
	if (slide === undefined) throw new Error("The saved presentation has no slide 3");
	return shapeNamed(slide, "Box");
}

const sp3d = (box: PptxShape) => find(box.xml, "p:spPr/a:sp3d");
const camera = (box: PptxShape) => find(box.xml, "p:spPr/a:scene3d/a:camera");

const BEVEL_OPTIONS = [
	"none",
	"round",
	"relaxed-inset",
	"cross",
	"cool-slant",
	"angle",
	"soft-round",
	"convex",
	"slope",
	"divot",
	"riblet",
	"hard-edge",
	"art-deco",
];
const LENGTH = { default: 0, min: 0, max: 1584 };

test("slides.three-d.bevel", async () => {
	const tool = await openFixture();
	await selectObjects(tool, 3, "Box");
	await tool.run("shape.bevel", { top: "round", topWidth: 6, topHeight: 6 });
	const bevel = find(sp3d(await savedBox(tool)), "a:bevelT");
	expect(bevel, "a:bevelT").toBeDefined();
	expect(bevel?.attributes.prst ?? "circle", "a:bevelT's prst, circle when left out").toBe(
		"circle",
	);
	expectAttribute(bevel, "w", 76_200, { tolerance: EMU, absent: 76_200 });
	expectAttribute(bevel, "h", 76_200, { tolerance: EMU, absent: 76_200 });
});

test("slides.three-d.rotation-preset", async () => {
	const tool = await openFixture();
	await selectObjects(tool, 3, "Box");
	await tool.run("shape.rotation-3d", { preset: "Isometric: Left Down" });
	expect(camera(await savedBox(tool))?.attributes.prst).toBe("isometricLeftDown");
});

test("slides.three-d.rotation-angles", async () => {
	const values = random("slides.three-d.rotation-angles");
	const [x, y, z] = [values.int(1, 359), values.int(1, 359), values.int(1, 359)];
	const tool = await openFixture();
	await selectObjects(tool, 3, "Box");
	await tool.run("shape.rotation-3d", { x, y, z });
	const rotation = find(camera(await savedBox(tool)), "a:rot");
	expectAttribute(rotation, "lon", x * 60_000, { tolerance: ANGLE });
	expectAttribute(rotation, "lat", y * 60_000, { tolerance: ANGLE });
	expectAttribute(rotation, "rev", z * 60_000, { tolerance: ANGLE });
});

test("slides.three-d.format", async () => {
	const values = random("slides.three-d.format");
	const depth = values.int(1, 100);
	const accent = values.int(1, 6);
	const lightingAngle = values.int(1, 359);
	const tool = await openFixture();
	await selectObjects(tool, 3, "Box");
	await tool.run("shape.three-d-format", {
		depth,
		depthColour: `Accent ${accent}`,
		material: "metal",
		lighting: "sunrise",
		lightingAngle,
	});
	const box = await savedBox(tool);
	const shape3d = sp3d(box);
	expectAttribute(shape3d, "extrusionH", depth * EMU_PER_POINT, { tolerance: EMU });
	expectScheme(find(shape3d, "a:extrusionClr"), `accent${accent}`);
	expect(shape3d?.attributes.prstMaterial).toBe("metal");
	const rig = find(box.xml, "p:spPr/a:scene3d/a:lightRig");
	expect(rig?.attributes.rig).toBe("sunrise");
	expectAttribute(find(rig, "a:rot"), "rev", lightingAngle * 60_000, { tolerance: ANGLE });
});

/** Whether a saved camera is turned: a preset other than the flat front view, or a rotation about any axis. */
function turned(view: XmlElement | undefined): boolean {
	if (view === undefined) return false;
	const rotation = find(view, "a:rot");
	const angles = ["lat", "lon", "rev"].map((name) => numberAt(rotation, name) ?? 0);
	return (
		view.attributes.prst !== "orthographicFront" || angles.some((angle) => angle % 21_600_000 !== 0)
	);
}

test("slides.three-d.reset", async () => {
	const tool = await openFixture();
	await selectObjects(tool, 3, "Box");
	await tool.run("shape.bevel", { top: "round", topWidth: 6, topHeight: 6 });
	await tool.run("shape.rotation-3d", { preset: "Isometric: Left Down" });
	await tool.run("shape.three-d-format", { reset: true });
	await tool.run("shape.rotation-3d", { reset: true });
	const box = await savedBox(tool);
	expect(find(sp3d(box), "a:bevelT"), "a:bevelT").toBeUndefined();
	expect(numberAt(sp3d(box), "extrusionH") ?? 0, "extrusionH").toBe(0);
	expect(turned(camera(box)), "the camera is turned").toBe(false);
	const format = await dialogSettings(tool, "shape.three-d-format");
	expect(format.material).toBe("warm-matte");
	expect(format.lighting).toBe("three-point");
	const rotation = await dialogSettings(tool, "shape.rotation-3d");
	for (const axis of ["x", "y", "z"]) {
		expect(Math.abs(numberIn(rotation, axis)), `${axis} Rotation`).toBeLessThanOrEqual(
			TOLERANCE.length,
		);
	}
});

test("slides.three-d.settings", async () => {
	const tool = await openFixture();
	await selectObjects(tool, 3, "Box");
	await expectSettings(tool, "shape.bevel", {
		top: { default: "none", options: BEVEL_OPTIONS },
		topWidth: LENGTH,
		topHeight: LENGTH,
		bottom: { default: "none", options: BEVEL_OPTIONS },
		bottomWidth: LENGTH,
		bottomHeight: LENGTH,
	});
	await expectSettings(tool, "shape.three-d-format", {
		depth: LENGTH,
		contour: LENGTH,
		material: {
			default: "warm-matte",
			options: [
				"matte",
				"warm-matte",
				"plastic",
				"metal",
				"dark-edge",
				"soft-edge",
				"flat",
				"wireframe",
				"powder",
				"clear",
				"soft-metal",
			],
		},
		lighting: {
			default: "three-point",
			options: [
				"three-point",
				"balanced",
				"soft",
				"harsh",
				"flood",
				"contrasting",
				"morning",
				"sunrise",
				"sunset",
				"chilly",
				"freezing",
				"flat",
				"two-point",
				"glow",
				"bright-room",
			],
		},
		lightingAngle: { default: 0, min: 0, max: 359 },
	});
	await expectSettings(tool, "shape.rotation-3d", {
		x: { default: 0, min: 0, max: 359.9 },
		y: { default: 0, min: 0, max: 359.9 },
		z: { default: 0, min: 0, max: 359.9 },
		perspective: { default: 0, min: 0, max: 120 },
		keepTextFlat: { default: false },
	});
});
