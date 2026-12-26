import { t } from "../text.ts";
import type { NoEffect } from "./effect-galleries.ts";
import { type EffectPreset, type PresetGroup, presetGroup } from "./effect-preset.ts";
import { element, type XmlElement } from "./xml.ts";

type TextKey = Parameters<typeof t>[0];

/** How a camera has an object turned, in degrees: about the vertical axis, about the horizontal one, and in the slide's plane. */
export interface CameraAngles {
	readonly x: number;
	readonly y: number;
	readonly z: number;
}

interface Camera extends CameraAngles {
	/** As commands take it, such as Left Down, after the name of its kind. */
	readonly name: string;
	readonly label: TextKey;
	/** Its name in a:camera. */
	readonly preset: string;
}

/** Cameras that share the start of their names. */
interface CameraKind {
	readonly name: string;
	readonly label: TextKey;
	readonly cameras: readonly Camera[];
}

function camera(
	name: string,
	label: TextKey,
	preset: string,
	[x, y, z]: readonly [number, number, number] = [0, 0, 0],
): Camera {
	return { name, label, preset, x, y, z };
}

const PARALLEL: readonly CameraKind[] = [
	{
		name: "Isometric",
		label: "camera.isometric",
		cameras: [
			camera("Left Down", "camera.left-down", "isometricLeftDown", [45, 35, 0]),
			camera("Right Up", "camera.right-up", "isometricRightUp", [315, 35, 0]),
			camera("Top Up", "camera.top-up", "isometricTopUp", [314.7, 324.6, 60.2]),
			camera("Bottom Down", "camera.bottom-down", "isometricBottomDown", [314.7, 35.4, 299.8]),
		],
	},
	{
		name: "Off Axis 1",
		label: "camera.off-axis-1",
		cameras: [
			camera("Left", "effect-place.left", "isometricOffAxis1Left", [64, 18, 0]),
			camera("Right", "effect-place.right", "isometricOffAxis1Right", [334, 18, 0]),
			camera("Top", "effect-place.top", "isometricOffAxis1Top", [306.5, 301.3, 57.6]),
		],
	},
	{
		name: "Off Axis 2",
		label: "camera.off-axis-2",
		cameras: [
			camera("Left", "effect-place.left", "isometricOffAxis2Left", [26, 18, 0]),
			camera("Right", "effect-place.right", "isometricOffAxis2Right", [296, 18, 0]),
			camera("Top", "effect-place.top", "isometricOffAxis2Top", [53.5, 301.3, 302.4]),
		],
	},
];

const PERSPECTIVE: readonly CameraKind[] = [
	{
		name: "Perspective",
		label: "shape-effects.perspective",
		cameras: [
			camera("Front", "camera.front", "perspectiveFront"),
			camera("Left", "effect-place.left", "perspectiveLeft", [20, 0, 0]),
			camera("Right", "effect-place.right", "perspectiveRight", [340, 0, 0]),
			camera("Below", "effect-place.below", "perspectiveBelow", [0, 20, 0]),
			camera("Above", "camera.above", "perspectiveAbove", [0, 340, 0]),
			camera(
				"Relaxed Moderately",
				"camera.relaxed-moderately",
				"perspectiveRelaxedModerately",
				[0, 324.8, 0],
			),
			camera("Relaxed", "camera.relaxed", "perspectiveRelaxed", [0, 309.6, 0]),
			camera(
				"Contrasting Left",
				"camera.contrasting-left",
				"perspectiveContrastingLeftFacing",
				[43.9, 10.4, 356.4],
			),
			camera(
				"Contrasting Right",
				"camera.contrasting-right",
				"perspectiveContrastingRightFacing",
				[316.1, 10.4, 3.6],
			),
			camera(
				"Heroic Extreme Left",
				"camera.heroic-left",
				"perspectiveHeroicExtremeLeftFacing",
				[34.5, 8.1, 357.1],
			),
			camera(
				"Heroic Extreme Right",
				"camera.heroic-right",
				"perspectiveHeroicExtremeRightFacing",
				[325.5, 8.1, 2.9],
			),
		],
	},
];

/** An oblique camera shows the front of an object as it is, and only its depth at a slant. */
const OBLIQUE: readonly CameraKind[] = [
	{
		name: "Oblique",
		label: "camera.oblique",
		cameras: [
			camera("Top Left", "effect-place.top-left", "obliqueTopLeft"),
			camera("Top Right", "effect-place.top-right", "obliqueTopRight"),
			camera("Bottom Left", "effect-place.bottom-left", "obliqueBottomLeft"),
			camera("Bottom Right", "effect-place.bottom-right", "obliqueBottomRight"),
		],
	},
];

const CAMERAS = new Map(
	[...PARALLEL, ...PERSPECTIVE, ...OBLIQUE]
		.flatMap(({ cameras }) => cameras)
		.map((each) => [each.preset, each]),
);

/** The angles of a camera by its name in a:camera. One that Slides does not know looks straight at the object. */
export function cameraAngles(preset: string): CameraAngles {
	return CAMERAS.get(preset) ?? { x: 0, y: 0, z: 0 };
}

export function cameraElement(preset: string): XmlElement {
	return element("a:camera", { prst: preset });
}

function cameraPresets({ name: kind, label: kindLabel, cameras }: CameraKind): EffectPreset[] {
	return cameras.map(({ name, label, preset }) => ({
		name: `${kind}: ${name}`,
		label: () => t("camera.name", { kind: t(kindLabel), view: t(label) }),
		element: cameraElement(preset),
	}));
}

export const NO_CAMERA: NoEffect = { name: "No Rotation", label: "camera.none" };

/** The gallery of 3-D rotations. */
export const CAMERA_PRESETS: readonly PresetGroup[] = [
	presetGroup("camera.parallel", PARALLEL.flatMap(cameraPresets), 6),
	presetGroup("shape-effects.perspective", PERSPECTIVE.flatMap(cameraPresets), 6),
	presetGroup("camera.oblique", OBLIQUE.flatMap(cameraPresets), 6),
];
