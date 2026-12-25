import { childElements, withChildren, type XmlElement } from "./xml.ts";

/** An element without `target`, and without the elements that held nothing else. */
export function withoutElement(parent: XmlElement, target: XmlElement): XmlElement | undefined {
	const children = childElements(parent);
	const at = children.findIndex((child) => child === target || contains(child, target));
	const child = children[at];
	if (child === undefined) return parent;
	const rest = child === target ? undefined : withoutElement(child, target);
	const kept = children.flatMap((each, index) => (index === at ? (rest ?? []) : each));
	const isBare = kept.every((each) => ["w:rPr", "mc:Fallback"].includes(each.name));
	return isBare && parent.name !== "w:p" ? undefined : withChildren(parent, kept);
}

/** Whether an element is somewhere inside another. */
export function contains(parent: XmlElement, target: XmlElement): boolean {
	return childElements(parent).some((child) => child === target || contains(child, target));
}
