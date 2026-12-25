import { withFrameLock, withGraphicLock } from "./aspect-lock.ts";
import { type Drawing, graphicTrail } from "./drawing.ts";
import { graphicHolding } from "./floating-object.ts";
import { changeInside } from "./with-nodes.ts";
import { contains } from "./without-element.ts";
import { childElements, element, findChild, withChildren, type XmlElement } from "./xml.ts";

/** What an element of a group that draws an object holds its name in, for those that hold it themselves. */
const NAMES: Readonly<Record<string, string>> = {
	"wps:wsp": "wps:cNvPr",
	"wpg:wgp": "wpg:cNvPr",
	"wpg:grpSp": "wpg:cNvPr",
};

/** What the elements that hold their object's name deeper have around it. */
const HOLDERS: Readonly<Record<string, { readonly holder: string; readonly names: string }>> = {
	"pic:pic": { holder: "pic:nvPicPr", names: "pic:cNvPr" },
	"w14:contentPart": { holder: "w14:nvContentPartPr", names: "w14:cNvPr" },
};

const GROUP_FRAME = "wpg:graphicFrame";

/** The prefixes that the elements from `root` down to `target` declare, which it takes along to another place. */
export function prefixesAround(root: XmlElement, target: XmlElement): Record<string, string> {
	const declared = Object.fromEntries(
		Object.entries(root.attributes).filter(([name]) => name.startsWith("xmlns:")),
	);
	const next = childElements(root).find((child) => contains(child, target));
	return next === undefined ? declared : { ...declared, ...prefixesAround(next, target) };
}

/** An element that declares prefixes itself. */
export function withPrefixes(
	own: XmlElement,
	prefixes: Readonly<Record<string, string>>,
): XmlElement {
	return { ...own, attributes: { ...prefixes, ...own.attributes } };
}

function renamed(own: XmlElement, name: string): XmlElement {
	return { ...own, name };
}

/** The element that draws an object, holding the object's name as in a group. */
function named(graphic: XmlElement, names: XmlElement): XmlElement {
	const deeper = HOLDERS[graphic.name];
	if (deeper !== undefined) {
		return changeInside(graphic, (child) => {
			if (child.name !== deeper.holder) return child;
			const others = childElements(child).filter(({ name }) => name !== deeper.names);
			return withChildren(child, [renamed(names, deeper.names), ...others]);
		});
	}
	const name = NAMES[graphic.name] ?? "";
	const others = childElements(graphic).filter((child) => child.name !== name);
	return withChildren(graphic, [renamed(names, name), ...others]);
}

/** The wpg:graphicFrame that holds what only an a:graphic can, such as a chart. */
function groupFrame(graphic: XmlElement, names: XmlElement): XmlElement {
	return element(GROUP_FRAME, {}, [
		renamed(names, "wpg:cNvPr"),
		element("wpg:cNvFrPr"),
		element("wpg:xfrm", {}, [element("a:off", { x: 0, y: 0 }), element("a:ext", { cx: 0, cy: 0 })]),
		graphic,
	]);
}

/** The element that draws a floating object as a group holds it, with the object's name in it. */
export function graphicInGroup(drawing: Drawing): XmlElement | undefined {
	const trail = graphicTrail(drawing.element);
	const graphic = trail.at(-1);
	const holder = trail.find(({ name }) => name === "a:graphic");
	if (graphic === undefined || holder === undefined) return undefined;
	const names = drawing.names ?? element("wp:docPr", { id: 0, name: drawing.name });
	const isKnown = NAMES[graphic.name] !== undefined || HOLDERS[graphic.name] !== undefined;
	const inside = isKnown ? named(graphic, names) : groupFrame(holder, names);
	const own = inside.name === "wpg:wgp" ? renamed(inside, "wpg:grpSp") : inside;
	const locked = withGraphicLock(own, drawing.keepsRatio);
	return withPrefixes(locked, prefixesAround(drawing.element, graphic));
}

/** What a wp:anchor holds of an object: its name, its lock and its a:graphic. */
export interface GraphicParts {
	readonly names: XmlElement;
	readonly graphic: XmlElement;
	/** The name of the element in the a:graphic that draws the object. */
	readonly content: string;
}

/** What an object of a group is drawn by once that lets it go, `own` being the element that draws it, framed as it stands then. */
export function graphicAlone(drawing: Drawing, own: XmlElement): GraphicParts {
	const names = renamed(
		drawing.names ?? element("wp:docPr", { id: 0, name: drawing.name }),
		"wp:docPr",
	);
	if (own.name === GROUP_FRAME) {
		const graphic = findChild(own, "a:graphic") ?? element("a:graphic");
		return { names, graphic, content: GROUP_FRAME };
	}
	const bare = own.children.filter((child) => child !== drawing.names);
	// A picture keeps its name in itself too, as files must have it.
	const plain = NAMES[own.name] === undefined ? own : withChildren(own, bare);
	const alone = plain.name === "wpg:grpSp" ? renamed(plain, "wpg:wgp") : plain;
	return { names, graphic: graphicHolding(alone), content: alone.name };
}

/** The parts of a wp:anchor or wp:inline that draw an object and name it, in their order. */
export function framedParts({ names, graphic }: GraphicParts, keepsRatio: boolean): XmlElement[] {
	return childElements(withFrameLock(element("wp:anchor", {}, [names, graphic]), keepsRatio));
}
