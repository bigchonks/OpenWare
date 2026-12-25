import type { XmlElement, XmlNode } from "./xml.ts";

/** What is made of an element, whose own children were rebuilt before it: another one, several or none. */
export type Rebuild = (element: XmlElement) => XmlElement | readonly XmlElement[];

function rebuiltNode(node: XmlNode, change: Rebuild): readonly XmlNode[] {
	return typeof node === "string" ? [node] : rebuilt([node], change);
}

/**
 * Elements made anew from the innermost out, each changed on the way. An edit finds an element by
 * its identity, so what is put into a document a second time may share none with the first. An
 * alternative keeps no fallback, which would show it as it was.
 */
export function rebuilt(
	elements: readonly XmlElement[],
	change: Rebuild = (element) => element,
): XmlElement[] {
	return elements.flatMap((element) => {
		if (element.name === "mc:Fallback") return [];
		const children = element.children.flatMap((child) => rebuiltNode(child, change));
		return change({ ...element, children });
	});
}
