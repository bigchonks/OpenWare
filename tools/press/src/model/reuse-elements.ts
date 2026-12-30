import { alignItems } from "./aligned-items.ts";
import { withChildren, type XmlElement, type XmlNode } from "./xml.ts";

function isSameNode(one: XmlNode, other: XmlNode): boolean {
	if (one === other) return true;
	if (typeof one === "string" || typeof other === "string") return false;
	const names = Object.keys(one.attributes);
	return (
		one.name === other.name &&
		one.children.length === other.children.length &&
		names.length === Object.keys(other.attributes).length &&
		names.every((name) => one.attributes[name] === other.attributes[name]) &&
		one.children.every((child, at) => isSameNode(child, other.children[at] ?? ""))
	);
}

/** What came in place of some nodes, each element made of the next one of its name among those. */
function reuseInGap(before: readonly XmlNode[], after: readonly XmlNode[]): XmlNode[] {
	const old = before.filter((node) => typeof node !== "string");
	return after.map((made) => {
		if (typeof made === "string") return made;
		const place = old.findIndex(({ name }) => name === made.name);
		if (place < 0) return made;
		const [version = made] = old.splice(0, place + 1).slice(-1);
		return reuseElements(version, made);
	});
}

/** An element read anew in which all that is as it was in an earlier version of it is made of that one's elements. What is known of those, such as where the cursor is, stays true. */
export function reuseElements(before: XmlElement, after: XmlElement): XmlElement {
	if (isSameNode(before, after)) return before;
	const { same, gaps } = alignItems(before.children, after.children, isSameNode);
	const children = [...after.children];
	for (const [from, to] of same) children[to] = before.children[from] ?? "";
	for (const { from, to, otherFrom, otherTo } of gaps) {
		const changed = reuseInGap(before.children.slice(from, to), children.slice(otherFrom, otherTo));
		children.splice(otherFrom, otherTo - otherFrom, ...changed);
	}
	return withChildren(after, children);
}
