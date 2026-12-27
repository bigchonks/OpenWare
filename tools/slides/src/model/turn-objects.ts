import { changeTransforms, hasTransform } from "./change-transforms.ts";
import { selectedObjects } from "./object-selection.ts";
import type { DrawnObject } from "./objects.ts";
import { angleUnits, UNITS_PER_DEGREE } from "./turn-point.ts";
import { booleanAttribute, numberAttribute, withAttribute, type XmlElement } from "./xml.ts";

/** The kinds of object that neither turn nor flip. */
const UPRIGHT_KINDS: ReadonlySet<string> = new Set(["table", "chart"]);

/** Whether an object can be turned and flipped. */
export function canTurn(object: DrawnObject): boolean {
	return hasTransform(object) && !UPRIGHT_KINDS.has(object.kind);
}

/** The selected objects that can be turned and flipped, back to front. */
export function turningObjects(): DrawnObject[] {
	return selectedObjects().filter(canTurn);
}

function degreesOf(transform: XmlElement): number {
	return numberAttribute(transform, "rot", 0) / UNITS_PER_DEGREE;
}

function withDegrees(transform: XmlElement, degrees: number): XmlElement {
	return withAttribute(transform, "rot", String(angleUnits(degrees)));
}

/** Turns each of the objects, the selected ones unless given, about its centre by the degrees clockwise that `turnOf` gives for it. */
export function turnObjects(
	turnOf: (object: DrawnObject) => number,
	objects: readonly DrawnObject[] = turningObjects(),
): void {
	changeTransforms(objects, (object) => {
		const turn = object.isMirrored ? -turnOf(object) : turnOf(object);
		return (transform) => withDegrees(transform, degreesOf(transform) + turn);
	});
}

/** Flips each selected object left to right or top to bottom as it is drawn, so a turned one leans the other way after. */
export function flipObjects(flip: "flipH" | "flipV"): void {
	changeTransforms(turningObjects(), () => (transform) => {
		const isFlipped = booleanAttribute(transform, flip) ?? false;
		const flipped = withAttribute(transform, flip, isFlipped ? "0" : "1");
		return withDegrees(flipped, -degreesOf(transform));
	});
}
