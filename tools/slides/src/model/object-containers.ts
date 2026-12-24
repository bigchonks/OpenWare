import { everyObject } from "./object-selection.ts";
import type { DrawnObject } from "./objects.ts";
import { findChild, type XmlElement } from "./xml.ts";

/** The shape tree of the slide whose part is `root`, and the elements of the groups among its `objects`, each before the groups inside it. */
export function containersOf(root: XmlElement, objects: readonly DrawnObject[]): XmlElement[] {
	const tree = findChild(root, "p:cSld/p:spTree");
	const groups = everyObject(objects).filter(({ kind }) => kind === "group");
	return [...(tree === undefined ? [] : [tree]), ...groups.map(({ source }) => source)];
}
