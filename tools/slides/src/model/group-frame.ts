import { boundsOf } from "../shared/bounds-of.ts";
import { boundsAround } from "./bounds-around.ts";
import { frameElements } from "./object-frame.ts";
import { chosenShape } from "./objects.ts";
import { type Place, turnedWith } from "./place-on-slide.ts";
import { membersOf } from "./placeholder.ts";
import {
	childMapping,
	type Frame,
	ON_SLIDE,
	propertiesOf,
	readFrame,
	readTurn,
	type Turn,
	transformOf,
} from "./read-transform.ts";
import { childElements, element, replaceElement, withChildren, type XmlElement } from "./xml.ts";

/** Where an object of a group is drawn in the coordinates of what holds the group, given both their transforms. */
export function placeOutside(
	group: XmlElement,
	transform: XmlElement,
): Place & Pick<Turn, "flipH" | "flipV"> {
	const frame = readFrame(group, ON_SLIDE);
	const groupTurn = readTurn(group, ON_SLIDE);
	const mapping = childMapping(group, frame, groupTurn);
	const { rotation, flipH, flipV } = readTurn(transform, mapping);
	const inside = { ...readFrame(transform, mapping), rotation };
	return { flipH, flipV, ...turnedWith(inside, { ...frame, rotation: groupTurn.rotation }) };
}

/** The upright rectangle that an object fills in the coordinates of what holds it, or none for one that has no transform. */
function filledBounds(member: XmlElement): Frame[] {
	const transform = transformOf([chosenShape(member)]);
	if (transform === undefined) return [];
	const { rotation } = readTurn(transform, ON_SLIDE);
	return [boundsOf({ ...readFrame(transform, ON_SLIDE), rotation })];
}

/** A group whose frame lies right around its objects, which stay where they are drawn. One that holds none stays as it is. */
export function fittedGroup(group: XmlElement): XmlElement {
	const properties = propertiesOf(group);
	const filled = membersOf(group).flatMap(filledBounds);
	if (properties === undefined || filled.length === 0) return group;
	const inner = frameElements(boundsAround(filled));
	const own = transformOf([group]);
	const transform = own ?? element("a:xfrm");
	const outer = frameElements(placeOutside(transform, element("a:xfrm", {}, inner)));
	const [offset, extent] = inner;
	const fitted = withChildren(transform, [
		...outer,
		element("a:chOff", offset?.attributes),
		element("a:chExt", extent?.attributes),
	]);
	const others = childElements(properties).filter((each) => each !== own);
	return replaceElement(group, properties, withChildren(properties, [fitted, ...others]));
}

function holdsAny(parent: XmlElement, elements: ReadonlySet<XmlElement>): boolean {
	return childElements(parent).some((each) => elements.has(each) || holdsAny(each, elements));
}

/** `parent` with each group inside it that holds one of the objects `changed`, however deep, fitted to its objects. */
export function withFittedGroups(parent: XmlElement, changed: ReadonlySet<XmlElement>): XmlElement {
	if (!holdsAny(parent, changed)) return parent;
	// From the inside out, as a group's frame follows those of the groups in it.
	const children = childElements(parent).map((each) => withFittedGroups(each, changed));
	const holder = withChildren(parent, children);
	return parent.name === "p:grpSp" ? fittedGroup(holder) : holder;
}
