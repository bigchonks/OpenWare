import { changeObjects } from "./change-objects.ts";
import { selectedObjects } from "./object-selection.ts";
import type { DrawnObject } from "./objects.ts";
import { withinTurn } from "./turn-point.ts";
import { emuOf } from "./units.ts";
import {
	booleanAttribute,
	childElements,
	element,
	findChild,
	numberAttribute,
	replaceElement,
	withAttribute,
	withChildren,
	type XmlElement,
} from "./xml.ts";

type Change = (transform: XmlElement) => XmlElement;

const UNITS_PER_DEGREE = 60_000;
const FULL_TURN = 360 * UNITS_PER_DEGREE;

/** The kinds of object that neither turn nor flip. */
const UPRIGHT_KINDS: ReadonlySet<string> = new Set(["table", "chart"]);

/** The elements of a shape that hold its a:xfrm. A graphic frame has a p:xfrm of its own instead. */
const PROPERTIES: readonly string[] = ["p:spPr", "p:grpSpPr"];

/** Whether an object can be turned and flipped. */
export function canTurn({ kind, source }: DrawnObject): boolean {
	const holdsTransform = childElements(source).some(
		({ name }) => name === "p:xfrm" || PROPERTIES.includes(name),
	);
	return holdsTransform && !UPRIGHT_KINDS.has(kind);
}

/** The selected objects that can be turned and flipped, back to front. */
export function turningObjects(): DrawnObject[] {
	return selectedObjects().filter(canTurn);
}

/** The a:xfrm of a placeholder that has none itself, as it is drawn: where its layout puts it. */
function inheritedTransform(object: DrawnObject): XmlElement {
	const attributes = {
		rot: angleUnits(object.rotation),
		flipH: object.flipH ? 1 : undefined,
		flipV: object.flipV ? 1 : undefined,
	};
	return element("a:xfrm", attributes, [
		element("a:off", { x: emuOf(object.left), y: emuOf(object.top) }),
		element("a:ext", { cx: emuOf(object.width), cy: emuOf(object.height) }),
	]);
}

/** A part of an object's element, with the transform it holds changed. Any other part stays as it is. */
function withChangedTransform(part: XmlElement, object: DrawnObject, change: Change): XmlElement {
	if (part.name === "p:xfrm") return change(part);
	if (!PROPERTIES.includes(part.name)) return part;
	const own = findChild(part, "a:xfrm");
	if (own !== undefined) return replaceElement(part, own, change(own));
	return withChildren(part, [change(inheritedTransform(object)), ...part.children]);
}

/** Changes the transforms of the selected objects that can be turned. */
function changeTransforms(changeFor: (object: DrawnObject) => Change): void {
	const items = turningObjects().map((object) => ({ object }));
	changeObjects(items, (source, { object }) => {
		const change = changeFor(object);
		const parts = childElements(source).map((part) => withChangedTransform(part, object, change));
		return withChildren(source, parts);
	});
}

/** An angle in degrees in the whole units that files hold. */
function angleUnits(degrees: number): number {
	return Math.round(withinTurn(degrees) * UNITS_PER_DEGREE) % FULL_TURN;
}

function degreesOf(transform: XmlElement): number {
	return numberAttribute(transform, "rot", 0) / UNITS_PER_DEGREE;
}

function withDegrees(transform: XmlElement, degrees: number): XmlElement {
	return withAttribute(transform, "rot", String(angleUnits(degrees)));
}

/** Turns each selected object about its centre, by the degrees clockwise that `turnOf` gives for it. */
export function turnObjects(turnOf: (object: DrawnObject) => number): void {
	changeTransforms((object) => {
		const turn = object.isMirrored ? -turnOf(object) : turnOf(object);
		return (transform) => withDegrees(transform, degreesOf(transform) + turn);
	});
}

/** Flips each selected object left to right or top to bottom as it is drawn, so a turned one leans the other way after. */
export function flipObjects(flip: "flipH" | "flipV"): void {
	changeTransforms(() => (transform) => {
		const isFlipped = booleanAttribute(transform, flip) ?? false;
		const flipped = withAttribute(transform, flip, isFlipped ? "0" : "1");
		return withDegrees(flipped, -degreesOf(transform));
	});
}
