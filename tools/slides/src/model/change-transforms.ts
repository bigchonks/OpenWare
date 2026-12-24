import { changeObjects } from "./change-objects.ts";
import { withFittedGroups } from "./group-frame.ts";
import { frameElements } from "./object-frame.ts";
import type { DrawnObject } from "./objects.ts";
import { withTableFilling } from "./table-element.ts";
import { withinTurn } from "./turn-point.ts";
import {
	childElements,
	element,
	findChild,
	replaceElement,
	withChildren,
	type XmlElement,
} from "./xml.ts";

type Change = (transform: XmlElement) => XmlElement;

/** An angle of one degree in the units that files hold. */
export const UNITS_PER_DEGREE = 60_000;
const FULL_TURN = 360 * UNITS_PER_DEGREE;

/** The elements of a shape that hold its a:xfrm. A graphic frame has a p:xfrm of its own instead. */
const PROPERTIES: readonly string[] = ["p:spPr", "p:grpSpPr"];

/** An angle in degrees in the whole units that files hold. */
export function angleUnits(degrees: number): number {
	return Math.round(withinTurn(degrees) * UNITS_PER_DEGREE) % FULL_TURN;
}

/** Whether an object's element has a place for the transform that says where it lies. */
export function hasTransform({ source }: DrawnObject): boolean {
	return childElements(source).some(({ name }) => name === "p:xfrm" || PROPERTIES.includes(name));
}

/** The a:xfrm of a placeholder that has none itself, as it is drawn: where its layout puts it. */
function inheritedTransform(object: DrawnObject): XmlElement {
	const attributes = {
		rot: angleUnits(object.rotation),
		flipH: object.flipH ? 1 : undefined,
		flipV: object.flipV ? 1 : undefined,
	};
	return element("a:xfrm", attributes, frameElements(object));
}

/** A part of an object's element, with the transform it holds changed. Any other part stays as it is. */
function withChangedTransform(part: XmlElement, object: DrawnObject, change: Change): XmlElement {
	if (part.name === "p:xfrm") return change(part);
	if (!PROPERTIES.includes(part.name)) return part;
	const own = findChild(part, "a:xfrm");
	if (own !== undefined) return replaceElement(part, own, change(own));
	return withChildren(part, [change(inheritedTransform(object)), ...part.children]);
}

/** An object's element with its transform changed. */
export function withTransform(object: DrawnObject, change: Change): XmlElement {
	const { source } = object;
	const parts = childElements(source).map((part) => withChangedTransform(part, object, change));
	return withChildren(source, parts);
}

/** An object's element with a transform of its own, also for a placeholder that lies where its layout puts it. */
export function withOwnTransform(object: DrawnObject): XmlElement {
	return withTransform(object, (transform) => transform);
}

/** Changes the transforms of objects of the current slide, each as `changeFor` tells, in one change to the presentation. The frames of the groups holding them follow. */
export function changeTransforms(
	objects: readonly DrawnObject[],
	changeFor: (object: DrawnObject) => Change,
): void {
	const changed = new Set<XmlElement>();
	const changeObject = (_: XmlElement, { object }: { readonly object: DrawnObject }) => {
		const moved = withTransform(object, changeFor(object));
		const made = withTableFilling(moved, object.source);
		changed.add(made);
		return made;
	};
	const items = objects.map((object) => ({ object }));
	changeObjects(items, changeObject, undefined, (root) => withFittedGroups(root, changed));
}
