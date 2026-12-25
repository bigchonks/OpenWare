import { withChildren, type XmlElement, type XmlNode } from "./xml.ts";

/**
 * An element with other children, or itself where they are its own. An alternative whose content
 * changes loses its fallback, which shows it as it was.
 */
export function withNodes(parent: XmlElement, children: readonly XmlNode[]): XmlElement {
	const isSame =
		children.length === parent.children.length &&
		children.every((child, at) => child === parent.children[at]);
	if (isSame) return parent;
	return withChildren(
		parent,
		children.filter((child) => typeof child === "string" || child.name !== "mc:Fallback"),
	);
}

/** An element with the elements directly inside it changed. */
export function changeInside(
	parent: XmlElement,
	change: (child: XmlElement) => XmlElement,
): XmlElement {
	return withNodes(
		parent,
		parent.children.map((child) => (typeof child === "string" ? child : change(child))),
	);
}
