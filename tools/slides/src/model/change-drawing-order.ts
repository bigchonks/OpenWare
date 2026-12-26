import { changeSlide, currentSlide, documentPackage, objectSelection } from "./document.ts";
import { containersOf } from "./object-containers.ts";
import { namesOf } from "./object-names.ts";
import { selectedObjects } from "./object-selection.ts";
import { readPart, withPart } from "./package.ts";
import { membersOf } from "./placeholder.ts";
import { replaceElement, withChildren, type XmlElement } from "./xml.ts";

/** Gives the members of a shape tree or group, back to front, in their new order. */
type OrderMembers = (members: readonly XmlElement[]) => readonly XmlElement[];

/** A shape tree or group with its members in the order that `orderMembers` gives them. */
function withOrder(container: XmlElement, orderMembers: OrderMembers): XmlElement {
	const members = membersOf(container);
	const ordered = orderMembers(members);
	if (ordered.every((member, index) => member === members[index])) return container;
	const placed = new Map(members.map((member, index) => [member, ordered[index]]));
	const children = container.children.map((child) =>
		typeof child === "string" ? child : (placed.get(child) ?? child),
	);
	return withChildren(container, children);
}

/** Changes the drawing order of the current slide, and of each group on it, to what `orderMembers` gives. What is selected stays. */
export function changeDrawingOrder(orderMembers: OrderMembers): void {
	const [pack, slide] = [documentPackage(), currentSlide()];
	if (pack === null || slide === undefined) return;
	const root = readPart(pack, slide.path);
	const changed = containersOf(root, slide.objects).reduce(
		(current, container) => replaceElement(current, container, withOrder(container, orderMembers)),
		root,
	);
	if (changed === root) return;
	const selected = selectedObjects().map(({ source }) => source);
	const next = withPart(pack, slide.path, changed);
	changeSlide(next, { ...objectSelection(), names: namesOf(next, slide.path, selected) });
}
