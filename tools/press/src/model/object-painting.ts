import { bringRelations } from "./bring-relations.ts";
import type { Drawing } from "./drawing.ts";
import { fillElement, fillFormat, themeFormat } from "./fill.ts";
import { withInside } from "./new-object.ts";
import type { OpenDocument } from "./open-document.ts";
import type { OfficePackage } from "./package.ts";
import { rebuilt } from "./rebuilt.ts";
import { changeShapes, graphicOf, type TextShape } from "./shape-text.ts";
import type { Theme } from "./theme.ts";
import {
	childElements,
	element,
	findChild,
	numberAttribute,
	withChildren,
	type XmlElement,
} from "./xml.ts";

/** The formatting picked up from an object. */
export interface PickedObject {
	/** The document and the path of the part it was picked up in, whose pictures it may show. */
	readonly origin: OpenDocument;
	readonly part: string;
	/** Its fill, or undefined for one that has none to give, as a picture. */
	readonly fill: XmlElement | undefined;
	/** Its a:ln. */
	readonly line: XmlElement;
	readonly effects: readonly XmlElement[];
}

/** The kinds of object that have a fill, an outline and effects. */
const PAINTED: ReadonlySet<string> = new Set(["shape", "text-box", "connector", "picture"]);

const NO_FILL = element("a:noFill");
/** The width of a line that tells none, in drawing units. */
const USUAL_WIDTH = "9525";

/** What an a:ln holds after its fill, each the names that take one another's place. */
const LINE_PARTS = [
	["a:prstDash", "a:custDash"],
	["a:round", "a:bevel", "a:miter"],
	["a:headEnd"],
	["a:tailEnd"],
];

const EFFECTS = ["a:effectLst", "a:effectDag"];
const DEPTH = ["a:scene3d", "a:sp3d"];

/** What stands before the fill in the properties of an object. */
const GEOMETRY = ["a:xfrm", "a:custGeom", "a:prstGeom"];

function lookOf(graphic: XmlElement): XmlElement | undefined {
	return childElements(graphic).find(({ name }) => name === "wps:spPr" || name === "pic:spPr");
}

function oneOf(holder: XmlElement | undefined, names: readonly string[]): XmlElement | undefined {
	return childElements(holder).find(({ name }) => names.includes(name));
}

/** The objects named that have a look of their own, with those inside the groups named. */
function paintedObjects({ drawings }: OpenDocument, names: readonly string[]): TextShape[] {
	const chosen = (drawing: Drawing): Drawing[] =>
		names.includes(drawing.name) ? withInside(drawing) : drawing.children.flatMap(chosen);
	return drawings.flatMap((anchored) =>
		chosen(anchored.drawing)
			.filter(({ kind }) => PAINTED.has(kind))
			.map((drawing) => ({ anchored, drawing })),
	);
}

/** Whether none of the objects named has a look to pick up. */
export function hasNoLook(document: OpenDocument, names: readonly string[]): boolean {
	return paintedObjects(document, names).length === 0;
}

// Picking up

/** A format of the theme in the colour that a shape style's reference to it passes on. */
function inPassedColour(format: XmlElement, reference: XmlElement | undefined): XmlElement {
	const [passed = element("a:srgbClr", { val: "000000" })] = childElements(reference);
	const [coloured = format] = rebuilt([format], (each) => {
		const isPassed = each.name === "a:schemeClr" && each.attributes.val === "phClr";
		return isPassed ? withChildren(passed, [...passed.children, ...each.children]) : each;
	});
	return coloured;
}

/** The format that a shape style's reference, such as its a:lnRef, names in one of the theme's lists. */
function referencedFormat(
	theme: Theme,
	list: string,
	reference: XmlElement | undefined,
): XmlElement | undefined {
	const format = themeFormat(theme, list, numberAttribute(reference, "idx", 0));
	return format && inPassedColour(format, reference);
}

/** The fill that an object shows. What its group fills shows none of its own. */
function shownFill(graphic: XmlElement, theme: Theme): XmlElement | undefined {
	const own = fillElement(lookOf(graphic));
	if (own !== undefined) return own.name === "a:grpFill" ? undefined : own;
	if (graphic.name === "pic:pic") return undefined;
	const reference = findChild(graphic, "wps:style/a:fillRef");
	const format = fillFormat(theme, reference);
	return format === undefined ? NO_FILL : inPassedColour(format, reference);
}

/** The outline that an object shows, told in full so that no style of another object adds to it. */
function shownLine(graphic: XmlElement, theme: Theme): XmlElement {
	const own = findChild(lookOf(graphic), "a:ln");
	const format = referencedFormat(theme, "a:lnStyleLst", findChild(graphic, "wps:style/a:lnRef"));
	const fill = fillElement(own) ?? fillElement(format) ?? NO_FILL;
	const parts = LINE_PARTS.flatMap((names) => oneOf(own, names) ?? oneOf(format, names) ?? []);
	const isDashed = oneOf(withChildren(fill, parts), ["a:prstDash", "a:custDash"]) !== undefined;
	const dash = isDashed ? [] : [element("a:prstDash", { val: "solid" })];
	const attributes = { w: USUAL_WIDTH, ...format?.attributes, ...own?.attributes };
	return element("a:ln", attributes, [fill, ...dash, ...parts]);
}

/** The effects that an object shows, such as its shadow and its bevel. */
function shownEffects(graphic: XmlElement, theme: Theme): XmlElement[] {
	const look = lookOf(graphic);
	const reference = findChild(graphic, "wps:style/a:effectRef");
	const format = referencedFormat(theme, "a:effectStyleLst", reference);
	const effects = oneOf(look, EFFECTS) ?? oneOf(format, EFFECTS) ?? element("a:effectLst");
	const depth = DEPTH.flatMap((name) => findChild(look, name) ?? findChild(format, name) ?? []);
	return [effects, ...depth];
}

/** Picks up the look of the first of the objects named that has one. */
export function pickObject(
	document: OpenDocument,
	names: readonly string[],
): PickedObject | undefined {
	const [first] = paintedObjects(document, names);
	if (first === undefined) return undefined;
	const { theme } = document.looks;
	const graphic = graphicOf(first.drawing);
	return {
		origin: document,
		part: first.anchored.paragraph.story.part,
		fill: shownFill(graphic, theme),
		line: shownLine(graphic, theme),
		effects: shownEffects(graphic, theme),
	};
}

// Giving

/** The element that draws an object with another look, `fill` undefined where it keeps its own. */
function withLook(
	graphic: XmlElement,
	fill: XmlElement | undefined,
	others: readonly XmlElement[],
): XmlElement {
	const own = lookOf(graphic);
	if (own === undefined) return graphic;
	const ownFill = fillElement(own);
	const replaced = new Set(["a:ln", ...EFFECTS, ...DEPTH, ...GEOMETRY]);
	const rest = childElements(own).filter((each) => each !== ownFill && !replaced.has(each.name));
	const look = withChildren(own, [
		...childElements(own).filter(({ name }) => GEOMETRY.includes(name)),
		...[fill ?? ownFill ?? []].flat(),
		...others,
		...rest,
	]);
	return withChildren(
		graphic,
		childElements(graphic).map((each) => (each === own ? look : each)),
	);
}

/** The package with some objects of one of its parts in the picked look. */
function paintPart(
	pack: OfficePackage,
	path: string,
	objects: readonly TextShape[],
	{ origin, part, fill, line, effects }: PickedObject,
): OfficePackage {
	const elements = [line, ...effects, ...(fill === undefined ? [] : [fill])];
	const source = { pack: origin.pack, path: part };
	const brought = bringRelations({ pack, path }, source, elements);
	const others = brought.elements.slice(0, 1 + effects.length);
	const broughtFill = brought.elements[others.length];
	return changeShapes(brought, objects, (graphic) => withLook(graphic, broughtFill, others));
}

/** The document's package with the objects named in the picked look, or undefined where none takes it. */
export function objectsPainted(
	document: OpenDocument,
	names: readonly string[],
	picked: PickedObject,
): OfficePackage | undefined {
	const objects = paintedObjects(document, names);
	if (objects.length === 0) return undefined;
	const byPart = Map.groupBy(objects, ({ anchored }) => anchored.paragraph.story.part);
	return [...byPart].reduce(
		(pack, [part, each]) => paintPart(pack, part, each, picked),
		document.pack,
	);
}
