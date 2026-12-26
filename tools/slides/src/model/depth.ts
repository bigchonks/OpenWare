import { bevelProfile } from "./bevel-presets.ts";
import { type CameraAngles, cameraAngles, cameraElement } from "./camera-presets.ts";
import { joined, type Matrix, moved, turned } from "./matrix.ts";
import { propertiesOf } from "./read-transform.ts";
import { withDepthElements } from "./shape-fill.ts";
import { pointsOf } from "./units.ts";
import {
	childElements,
	element,
	findChild,
	numberAttribute,
	withElements,
	type XmlElement,
} from "./xml.ts";

/** The bevel along the edges of an object's front, in points. */
export interface Bevel {
	readonly width: number;
	readonly height: number;
	/** How high it stands from the outline in, at even steps, as shares of its height. */
	readonly profile: readonly number[];
}

/** How an object is turned out of the slide's plane, in degrees. */
export interface DepthView extends CameraAngles {
	/** How wide the camera sees. At 0 what lies further away looks no smaller. */
	readonly fieldOfView: number;
}

const DEGREE = 60_000;
/** How wide and how high a bevel is that gives no size, in EMU. */
const USUAL_BEVEL = 76_200;
/** How wide a camera with perspective sees, in degrees, unless a file tells. */
const USUAL_FIELD = 45;
/** The widest that Office Open XML lets a camera see, in degrees. */
const WIDEST_FIELD = 180;

/** The camera of an object that is not turned. */
const FRONT = "orthographicFront";

const SCENE_ORDER = ["a:camera", "a:lightRig", "a:backdrop", "a:extLst"];
const SOLID_ORDER = ["a:bevelT", "a:bevelB", "a:extrusionClr", "a:contourClr", "a:extLst"];

// Reading

/** The bevel of an object's front, or null for one without. */
export function bevelOf(source: XmlElement): Bevel | null {
	const bevel = findChild(propertiesOf(source), "a:sp3d/a:bevelT");
	if (bevel === undefined) return null;
	const side = (name: string) => pointsOf(Math.max(0, numberAttribute(bevel, name, USUAL_BEVEL)));
	const [width, height] = [side("w"), side("h")];
	if (width === 0 || height === 0) return null;
	return { width, height, profile: bevelProfile(bevel.attributes.prst) };
}

/** The angles that an a:camera has an object at: its own, or those of its preset. */
function anglesOf(camera: XmlElement): CameraAngles {
	const rotation = findChild(camera, "a:rot");
	if (rotation === undefined) return cameraAngles(camera.attributes.prst ?? FRONT);
	const angle = (name: string) => numberAttribute(rotation, name, 0) / DEGREE;
	return { x: angle("lon"), y: angle("lat"), z: angle("rev") };
}

function fieldOf(camera: XmlElement): number {
	if (!camera.attributes.prst?.startsWith("perspective")) return 0;
	const field = numberAttribute(camera, "fov", USUAL_FIELD * DEGREE) / DEGREE;
	return field >= 0 && field < WIDEST_FIELD ? field : USUAL_FIELD;
}

/** How an object is turned in three dimensions, or null for one that lies flat. */
export function depthView(source: XmlElement): DepthView | null {
	const camera = findChild(propertiesOf(source), "a:scene3d/a:camera");
	if (camera === undefined) return null;
	const { x, y, z } = anglesOf(camera);
	const isFlat = [x, y, z].every((angle) => angle % 360 === 0);
	return isFlat ? null : { x, y, z, fieldOfView: fieldOf(camera) };
}

/** Where a view puts the points of an object's frame, as seen from far away. */
export function viewMatrix(
	{ x, y, z }: CameraAngles,
	{ width, height }: { readonly width: number; readonly height: number },
): Matrix {
	const [across, down] = [x, y].map((angle) => (angle * Math.PI) / 180) as [number, number];
	const tilted: Matrix = [
		Math.cos(across),
		Math.sin(down) * Math.sin(across),
		0,
		Math.cos(down),
		0,
		0,
	];
	const about = joined(moved(-width / 2, -height / 2), tilted);
	return joined(joined(about, turned(-z)), moved(width / 2, height / 2));
}

// Changing

/** An a:scene3d as an object has it that is lit from above and seen from the front. */
function usualScene(): XmlElement {
	return element("a:scene3d", {}, [
		cameraElement(FRONT),
		element("a:lightRig", { rig: "threePt", dir: "t" }),
	]);
}

function isPlainFront(camera: XmlElement | undefined): boolean {
	return camera?.attributes.prst === FRONT && childElements(camera).length === 0;
}

/** The a:camera of an object, or undefined for one seen straight from the front, as those without one are. */
export function turnedCamera(source: XmlElement): XmlElement | undefined {
	const camera = findChild(propertiesOf(source), "a:scene3d/a:camera");
	return isPlainFront(camera) ? undefined : camera;
}

/** An object's element with an a:scene3d and an a:sp3d, each left out where it says nothing. */
function withScene(source: XmlElement, scene: XmlElement, solid: XmlElement): XmlElement {
	const isFlat = childElements(solid).length === 0 && Object.keys(solid.attributes).length === 0;
	if (!isFlat) return withDepthElements(source, [scene, solid]);
	return withDepthElements(source, isPlainFront(findChild(scene, "a:camera")) ? [] : [scene]);
}

function depthElements(source: XmlElement): { scene: XmlElement; solid: XmlElement } {
	const properties = propertiesOf(source);
	return {
		scene: findChild(properties, "a:scene3d") ?? usualScene(),
		solid: findChild(properties, "a:sp3d") ?? element("a:sp3d"),
	};
}

/** An object's element with an a:bevelT as the bevel of its front, or with none. */
export function withBevel(source: XmlElement, bevel: XmlElement | null): XmlElement {
	const { scene, solid } = depthElements(source);
	const added = bevel === null ? [] : [bevel];
	const bevelled = withElements(solid, { order: SOLID_ORDER, replaced: ["a:bevelT"], added });
	return withScene(source, scene, bevelled);
}

/** An object's element seen by an a:camera, or from the front. */
export function withCamera(source: XmlElement, camera: XmlElement | null): XmlElement {
	const { scene, solid } = depthElements(source);
	const added = [camera ?? cameraElement(FRONT)];
	const seen = withElements(scene, { order: SCENE_ORDER, replaced: ["a:camera"], added });
	return withScene(source, seen, solid);
}
