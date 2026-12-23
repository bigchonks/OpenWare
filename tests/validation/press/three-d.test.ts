import { expect, test } from "vitest";
import {
	dialogSettings,
	expectFrame,
	expectNear,
	expectSettings,
	find,
	numberAt,
	objectNamed,
	openFixture,
	type Press,
	random,
	selectObjects,
	TOLERANCE,
	type XmlElement,
} from "./support.ts";
import {
	ANGLE,
	EMU,
	EMU_PER_POINT,
	expectAttribute,
	expectScheme,
	inShape,
	numberIn,
	RECTANGLE,
	savedObject,
} from "./support-shapes.ts";

// A camera or bevel preset is the same whatever the shape, so these tests keep shapes.docx's
// Rectangle 1; the angles, depth and colour typed into the pane are drawn from the run's seed.

/** shapes.docx open with Rectangle 1 selected. */
async function withRectangle(): Promise<Press> {
	const tool = await openFixture("shapes.docx");
	await selectObjects(tool, RECTANGLE);
	return tool;
}

test("press.three-d.rotation-preset", async () => {
	const tool = await withRectangle();
	await tool.run("shape.rotation-3d", { preset: "Isometric: Left Down" });
	const camera = inShape(await savedObject(tool, RECTANGLE), "a:scene3d/a:camera");
	expect(camera?.attributes.prst).toBe("isometricLeftDown");
	const frame = { left: 100, top: 200, width: 150, height: 100 };
	expectFrame(objectNamed(tool, RECTANGLE), frame);
});

test("press.three-d.rotation-angles", async () => {
	const values = random("press.three-d.rotation-angles");
	const [x, y, z] = [values.int(1, 359), values.int(1, 359), values.int(1, 359)];
	const tool = await withRectangle();
	await tool.run("shape.rotation-3d", { x, y, z });
	const rotation = inShape(await savedObject(tool, RECTANGLE), "a:scene3d/a:camera/a:rot");
	expectAttribute(rotation, "lon", x * 60_000, { tolerance: ANGLE });
	expectAttribute(rotation, "lat", y * 60_000, { tolerance: ANGLE });
	expectAttribute(rotation, "rev", z * 60_000, { tolerance: ANGLE });
});

test("press.three-d.format", async () => {
	const values = random("press.three-d.format");
	const [depth, accent, lightingAngle] = [values.int(1, 100), values.int(1, 6), values.int(1, 359)];
	const tool = await withRectangle();
	await tool.run("shape.three-d-format", {
		depth,
		depthColour: `Accent ${accent}`,
		material: "metal",
		lighting: "sunrise",
		lightingAngle,
	});
	const saved = await savedObject(tool, RECTANGLE);
	const solid = inShape(saved, "a:sp3d");
	expectAttribute(solid, "extrusionH", depth * EMU_PER_POINT, { tolerance: EMU });
	expectScheme(find(solid, "a:extrusionClr"), `accent${accent}`);
	expect(solid?.attributes.prstMaterial).toBe("metal");
	const rig = inShape(saved, "a:scene3d/a:lightRig");
	expect(rig?.attributes.rig).toBe("sunrise");
	expectAttribute(find(rig, "a:rot"), "rev", lightingAngle * 60_000, { tolerance: ANGLE });
});

/** Whether a saved camera is turned: a preset other than the flat front view, or a rotation about any axis. */
function turned(camera: XmlElement | undefined): boolean {
	if (camera === undefined) return false;
	const angles = ["lat", "lon", "rev"].map((name) => numberAt(find(camera, "a:rot"), name) ?? 0);
	return (
		camera.attributes.prst !== "orthographicFront" ||
		angles.some((angle) => angle % 21_600_000 !== 0)
	);
}

test("press.three-d.reset", async () => {
	const tool = await withRectangle();
	await tool.run("shape.bevel", { top: "round", topWidth: 6, topHeight: 6 });
	await tool.run("shape.rotation-3d", { preset: "Isometric: Left Down" });
	await tool.run("shape.three-d-format", { reset: true });
	await tool.run("shape.rotation-3d", { reset: true });
	const saved = await savedObject(tool, RECTANGLE);
	expect(inShape(saved, "a:sp3d/a:bevelT"), "a:bevelT").toBeUndefined();
	expect(numberAt(inShape(saved, "a:sp3d"), "extrusionH") ?? 0, "extrusionH").toBe(0);
	expect(turned(inShape(saved, "a:scene3d/a:camera")), "the camera is turned").toBe(false);
	const format = await dialogSettings(tool, "shape.three-d-format");
	expect([format.material, format.lighting]).toEqual(["warm-matte", "three-point"]);
	const rotation = await dialogSettings(tool, "shape.rotation-3d");
	for (const axis of ["x", "y", "z"])
		expectNear(numberIn(rotation, axis), 0, TOLERANCE.length, `${axis} Rotation`);
});

/** `tool` with Perspective typed into the 3-D Rotation section after the preset Perspective: Front, without which it is disabled. */
function withPerspective(tool: Press): Press {
	const preset = "Perspective: Front";
	const run: Press["run"] = (command, args) => {
		const settings = args?.settings as Readonly<Record<string, unknown>> | undefined;
		if (settings?.perspective === undefined) return tool.run(command, args);
		return tool.run(command, { ...args, settings: { preset, ...settings } });
	};
	return {
		run,
		open: (files) => tool.open(files),
		state: () => tool.state(),
		save: (options) => tool.save(options),
		commands: () => tool.commands(),
	};
}

test("press.three-d.settings", async () => {
	const tool = await withRectangle();
	await expectSettings(withPerspective(tool), "press.three-d");
	const format = await dialogSettings(tool, "shape.three-d-format");
	expect([format.material, format.lighting]).toEqual(["warm-matte", "three-point"]);
});
