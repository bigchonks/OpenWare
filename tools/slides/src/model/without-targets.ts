import { childElements, findChild, withChildren, type XmlElement } from "./xml.ts";

/** The parts of a p:timing that play something, or hold others that do. */
const TIME_NODES: ReadonlySet<string> = new Set([
	"p:par",
	"p:seq",
	"p:excl",
	"p:anim",
	"p:animClr",
	"p:animEffect",
	"p:animMotion",
	"p:animRot",
	"p:animScale",
	"p:cmd",
	"p:set",
	"p:audio",
	"p:video",
]);

/** Those that play an effect, and not the sound or video that an object is. */
export const EFFECT_NODES: ReadonlySet<string> = new Set(
	[...TIME_NODES].filter((name) => name !== "p:audio" && name !== "p:video"),
);

type Ids = ReadonlySet<string>;

/** Whether a time node acts on one of the objects or waits for a click on it, itself and not by what it holds. */
function aimsAt(node: XmlElement, ids: Ids): boolean {
	return childElements(node).some((child) => {
		if (child.name === "p:childTnLst") return false;
		if (child.name === "p:spTgt") return ids.has(child.attributes.spid ?? "");
		return aimsAt(child, ids);
	});
}

function isEmptyList(parent: XmlElement, path: string): boolean {
	const list = findChild(parent, path);
	return list !== undefined && childElements(list).length === 0;
}

/** What is left of an element of a p:timing without the time nodes, of those named in `nodes`, that act on the objects, and those left holding none. */
function pruned(parent: XmlElement, ids: Ids, nodes: ReadonlySet<string>): XmlElement {
	const children = childElements(parent).flatMap((child) => {
		if (child.attributes.spid !== undefined && parent.name === "p:bldLst") {
			return ids.has(child.attributes.spid) ? [] : [child];
		}
		const isNode = nodes.has(child.name);
		if (isNode && aimsAt(child, ids)) return [];
		const left = pruned(child, ids, nodes);
		return isNode && isEmptyList(left, "p:cTn/p:childTnLst") ? [] : [left];
	});
	return withChildren(parent, children);
}

/** A slide's root element without the animations of the objects with `ids`: without all their time nodes, or those named in `nodes`. */
export function withoutTargets(
	root: XmlElement,
	ids: Ids,
	nodes: ReadonlySet<string> = TIME_NODES,
): XmlElement {
	const children = childElements(root).flatMap((child) => {
		if (child.name !== "p:timing") return [child];
		const left = pruned(child, ids, nodes);
		if (isEmptyList(left, "p:tnLst")) return [];
		return [
			withChildren(
				left,
				childElements(left).filter(
					({ name, children: own }) => name !== "p:bldLst" || own.length > 0,
				),
			),
		];
	});
	return withChildren(root, children);
}
