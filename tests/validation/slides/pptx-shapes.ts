import {
	colourIn,
	fillIn,
	lineIn,
	type DrawingColour as PptxColour,
	type DrawingFill as PptxFill,
	type DrawingLine as PptxLine,
	type DrawingStyleRef as PptxStyleRef,
	styleRef,
} from "../../harness/office/drawing.ts";
import { find, findAll, numberAt, textIn, type XmlElement } from "../../harness/office/xml.ts";

// What a saved slide's shapes hold, as the tests check it: each shape's frame in points, geometry,
// fill, line, effects, style and text, read from its DrawingML elements. Every summary keeps its
// element as `xml` for criteria that name other elements.

const EMU_PER_POINT = 12_700;

export { colourIn, fillIn, type PptxColour, type PptxFill, type PptxLine };

export interface PptxRun {
	/** The run's text; "\v" for a line break (a:br); a field's (a:fld) shown text. */
	readonly text: string;
	readonly kind: "run" | "break" | "field";
	/** a:rPr's attributes, such as {lang: "en-US", sz: "5400", b: "1"}. */
	readonly properties: Readonly<Record<string, string>>;
	/** sz in points, or null when the run has no size of its own. */
	readonly size: number | null;
	readonly bold: boolean;
	readonly italic: boolean;
	/** u, such as sng, or null. */
	readonly underline: string | null;
	/** a:latin's typeface, or null. */
	readonly font: string | null;
	/** Its a:solidFill's colour, or null. */
	readonly colour: PptxColour | null;
	readonly xml: XmlElement;
}

export interface PptxParagraph {
	/** The list level from 1: a:pPr's lvl plus 1. */
	readonly level: number;
	/** a:pPr's algn, such as ctr, or null. */
	readonly align: string | null;
	/** a:pPr's attributes. */
	readonly properties: Readonly<Record<string, string>>;
	readonly runs: readonly PptxRun[];
	/** The runs' text joined. */
	readonly text: string;
	/** a:endParaRPr's attributes, empty when it has none. */
	readonly end: Readonly<Record<string, string>>;
	readonly xml: XmlElement;
}

export interface PptxText {
	/** a:bodyPr's attributes, such as wrap, lIns or anchor. */
	readonly body: Readonly<Record<string, string>>;
	/** a:noAutofit (none), a:normAutofit (normal), a:spAutoFit (shape), or null when a:bodyPr has none. */
	readonly autofit: "none" | "normal" | "shape" | null;
	readonly paragraphs: readonly PptxParagraph[];
	/** The paragraphs' text joined by "\n". */
	readonly text: string;
	readonly xml: XmlElement;
}

export interface PptxShape {
	/** p:cNvPr's id and name; for ink, p:contentPart's p14:nvContentPartPr/p14:cNvPr. */
	readonly id: number;
	readonly name: string;
	/** The element: p:sp, p:cxnSp, p:pic, p:grpSp, p:graphicFrame or p:contentPart. */
	readonly element: string;
	readonly kind:
		| "shape"
		| "text-box"
		| "connector"
		| "picture"
		| "audio"
		| "video"
		| "group"
		| "table"
		| "chart"
		| "smartart"
		| "ink"
		| "other";
	/** p:cNvPr hidden (p14:cNvPr's for ink). */
	readonly hidden: boolean;
	/** p:ph's type (obj when it has none) and idx (0 when it has none), or null for a shape that is no placeholder. */
	readonly placeholder: { readonly type: string; readonly index: number } | null;
	/** Points from the slide's top-left corner: from a:xfrm (p14:xfrm for ink), through the groups it is in, or for a placeholder without one its layout's or master's. */
	readonly left: number;
	readonly top: number;
	readonly width: number;
	readonly height: number;
	/** Degrees clockwise, rot / 60,000. */
	readonly rotation: number;
	readonly flipH: boolean;
	readonly flipV: boolean;
	/** a:prstGeom's prst, custom for a:custGeom, or null. */
	readonly geometry: string | null;
	/** Its own fill in p:spPr, or null when it has none of its own. */
	readonly fill: PptxFill | null;
	/** Its own a:ln, or null. */
	readonly line: PptxLine | null;
	/** The names of a:effectLst's effects, such as a:outerShdw; empty when it has none. */
	readonly effects: readonly string[];
	/** Its p:style references, or null when it has no p:style. */
	readonly style: {
		readonly line: PptxStyleRef | null;
		readonly fill: PptxStyleRef | null;
		readonly effect: PptxStyleRef | null;
		readonly font: PptxStyleRef | null;
	} | null;
	/** Its p:txBody (or a table's or chart's text is not here), or null. */
	readonly text: PptxText | null;
	/** A group's shapes, back to front. */
	readonly children: readonly PptxShape[];
	readonly xml: XmlElement;
}

const flag = (value: string | undefined) => value === "1" || value === "true";

function run(element: XmlElement): PptxRun {
	const properties = find(element, "a:rPr");
	const kind = element.name === "a:br" ? "break" : element.name === "a:fld" ? "field" : "run";
	const attributes = properties?.attributes ?? {};
	const size = numberAt(properties, "sz");
	return {
		text: kind === "break" ? "\v" : textIn(find(element, "a:t")),
		kind,
		properties: attributes,
		size: size === undefined ? null : size / 100,
		bold: flag(attributes.b),
		italic: flag(attributes.i),
		underline: attributes.u ?? null,
		font: find(properties, "a:latin")?.attributes.typeface ?? null,
		colour: colourIn(find(properties, "a:solidFill")),
		xml: element,
	};
}

function paragraph(element: XmlElement): PptxParagraph {
	const properties = find(element, "a:pPr")?.attributes ?? {};
	const runs = element.children
		.filter((child) => ["a:r", "a:br", "a:fld"].includes(child.name))
		.map(run);
	return {
		level: Number(properties.lvl ?? 0) + 1,
		align: properties.algn ?? null,
		properties,
		runs,
		text: runs.map((each) => each.text).join(""),
		end: find(element, "a:endParaRPr")?.attributes ?? {},
		xml: element,
	};
}

/** The text of a p:txBody, or of another element holding a:bodyPr and a:p, such as p188:txBody. */
export function textBody(element: XmlElement | undefined): PptxText | null {
	if (element === undefined) return null;
	const body = find(element, "a:bodyPr");
	const fit = body?.children.find((child) =>
		["a:noAutofit", "a:normAutofit", "a:spAutoFit"].includes(child.name),
	)?.name;
	const autofit =
		fit === undefined
			? null
			: ({ "a:noAutofit": "none", "a:normAutofit": "normal", "a:spAutoFit": "shape" } as const)[
					fit as "a:noAutofit"
				];
	const paragraphs = findAll(element, "a:p").map(paragraph);
	return {
		body: body?.attributes ?? {},
		autofit,
		paragraphs,
		text: paragraphs.map((each) => each.text).join("\n"),
		xml: element,
	};
}

// Frames

/** A frame in EMU: left, top, width, height. */
type Frame = readonly [number, number, number, number];
/** Places a frame in its group's coordinates on the slide. */
type Place = (frame: Frame) => Frame;

const SLIDE: Place = (frame) => frame;
const NON_VISUAL: Record<string, string> = {
	"p:sp": "p:nvSpPr",
	"p:cxnSp": "p:nvCxnSpPr",
	"p:pic": "p:nvPicPr",
	"p:grpSp": "p:nvGrpSpPr",
	"p:graphicFrame": "p:nvGraphicFramePr",
	"p:contentPart": "p14:nvContentPartPr",
};
function transform(element: XmlElement): XmlElement | undefined {
	if (element.name === "p:graphicFrame") return find(element, "p:xfrm");
	// Ink's p:contentPart, in an mc:AlternateContent, has its frame in p14:xfrm.
	if (element.name === "p:contentPart") return find(element, "p14:xfrm");
	return find(element, `${element.name === "p:grpSp" ? "p:grpSpPr" : "p:spPr"}/a:xfrm`);
}

function ownFrame(xfrm: XmlElement | undefined): Frame | undefined {
	const off = find(xfrm, "a:off");
	const ext = find(xfrm, "a:ext");
	if (off === undefined || ext === undefined) return undefined;
	return [
		numberAt(off, "x") ?? 0,
		numberAt(off, "y") ?? 0,
		numberAt(ext, "cx") ?? 0,
		numberAt(ext, "cy") ?? 0,
	];
}

/** How a group places its children: from their child offset and extent to its own frame. */
function groupPlace(xfrm: XmlElement | undefined, outer: Place): Place {
	const [x, y, cx, cy] = outer(ownFrame(xfrm) ?? [0, 0, 0, 0]);
	const childOff = find(xfrm, "a:chOff");
	const childExt = find(xfrm, "a:chExt");
	const [ox, oy] = [numberAt(childOff, "x") ?? 0, numberAt(childOff, "y") ?? 0];
	const sx = (numberAt(childExt, "cx") || cx) === 0 ? 1 : cx / (numberAt(childExt, "cx") || cx);
	const sy = (numberAt(childExt, "cy") || cy) === 0 ? 1 : cy / (numberAt(childExt, "cy") || cy);
	return ([fx, fy, fw, fh]) => [x + (fx - ox) * sx, y + (fy - oy) * sy, fw * sx, fh * sy];
}

const TITLES = new Set(["title", "ctrTitle"]);
const BODIES = new Set([
	"body",
	"obj",
	"subTitle",
	"pic",
	"chart",
	"tbl",
	"dgm",
	"media",
	"clipArt",
]);

/** The layout's or master's placeholder a placeholder takes what it lacks from: by idx in a layout, by kind in a master. */
export function parentPlaceholder(
	placeholder: { type: string; index: number },
	parents: readonly PptxShape[],
): PptxShape | undefined {
	const kind = (type: string) => (TITLES.has(type) ? "title" : BODIES.has(type) ? "body" : type);
	const sameKind = (shape: PptxShape) =>
		shape.placeholder !== null && kind(shape.placeholder.type) === kind(placeholder.type);
	const sameIndex = (shape: PptxShape) =>
		shape.placeholder?.index === placeholder.index && (placeholder.index !== 0 || sameKind(shape));
	return parents.find(sameIndex) ?? parents.find(sameKind);
}

const KINDS: Record<string, PptxShape["kind"]> = {
	"p:cxnSp": "connector",
	"p:grpSp": "group",
	"p:contentPart": "ink",
};
const FRAMES: Record<string, PptxShape["kind"]> = {
	table: "table",
	chart: "chart",
	diagram: "smartart",
};

function kindOf(element: XmlElement, nonVisual: XmlElement | undefined): PptxShape["kind"] {
	const media = find(nonVisual, "p:nvPr");
	if (element.name === "p:sp")
		return flag(find(nonVisual, "p:cNvSpPr")?.attributes.txBox) ? "text-box" : "shape";
	if (element.name === "p:pic")
		return find(media, "a:videoFile") ? "video" : find(media, "a:audioFile") ? "audio" : "picture";
	const uri = find(element, "a:graphic/a:graphicData")?.attributes.uri ?? "";
	return KINDS[element.name] ?? FRAMES[uri.slice(uri.lastIndexOf("/") + 1)] ?? "other";
}

interface Reading {
	place: Place;
	/** The layout's shapes, then the master's, which placeholders take their frames from. */
	parents: readonly (readonly PptxShape[])[];
}

function frameOf(
	element: XmlElement,
	placeholder: PptxShape["placeholder"],
	reading: Reading,
): Frame {
	const own = ownFrame(transform(element));
	if (own !== undefined) return reading.place(own);
	if (placeholder === null) return [0, 0, 0, 0];
	for (const parents of reading.parents) {
		const parent = parentPlaceholder(placeholder, parents);
		if (parent === undefined) continue;
		const { left, top, width, height } = parent;
		return [
			left * EMU_PER_POINT,
			top * EMU_PER_POINT,
			width * EMU_PER_POINT,
			height * EMU_PER_POINT,
		];
	}
	return [0, 0, 0, 0];
}

function placeholderOf(nonVisual: XmlElement | undefined): PptxShape["placeholder"] {
	const ph = find(nonVisual, "p:nvPr/p:ph");
	return ph === undefined
		? null
		: { type: ph.attributes.type ?? "obj", index: numberAt(ph, "idx") ?? 0 };
}

function styleOf(element: XmlElement): PptxShape["style"] {
	const style = find(element, "p:style");
	if (style === undefined) return null;
	const [line, fill, effect, font] = ["a:lnRef", "a:fillRef", "a:effectRef", "a:fontRef"].map(
		(name) => styleRef(style, name),
	);
	return { line: line ?? null, fill: fill ?? null, effect: effect ?? null, font: font ?? null };
}

/** What a shape's p:spPr (or a group's p:grpSpPr) gives it. */
function propertiesOf(
	element: XmlElement,
): Pick<PptxShape, "geometry" | "fill" | "line" | "effects"> {
	const properties = find(element, element.name === "p:grpSp" ? "p:grpSpPr" : "p:spPr");
	const custom = find(properties, "a:custGeom") ? "custom" : null;
	return {
		geometry: find(properties, "a:prstGeom")?.attributes.prst ?? custom,
		fill: fillIn(properties),
		line: lineIn(properties),
		effects: (find(properties, "a:effectLst")?.children ?? []).map((effect) => effect.name),
	};
}

function shape(element: XmlElement, reading: Reading): PptxShape {
	const nonVisual = find(element, NON_VISUAL[element.name] ?? "");
	const names = find(nonVisual, element.name === "p:contentPart" ? "p14:cNvPr" : "p:cNvPr");
	const placeholder = placeholderOf(nonVisual);
	const [left = 0, top = 0, width = 0, height = 0] = frameOf(element, placeholder, reading).map(
		(value) => value / EMU_PER_POINT,
	);
	const xfrm = transform(element);
	const group = element.name === "p:grpSp";
	return {
		id: numberAt(names, "id") ?? 0,
		name: names?.attributes.name ?? "",
		element: element.name,
		kind: kindOf(element, nonVisual),
		hidden: flag(names?.attributes.hidden),
		placeholder,
		...{ left, top, width, height },
		rotation: (numberAt(xfrm, "rot") ?? 0) / 60_000,
		flipH: flag(xfrm?.attributes.flipH),
		flipV: flag(xfrm?.attributes.flipV),
		...propertiesOf(element),
		style: styleOf(element),
		text: textBody(find(element, "p:txBody")),
		children: group
			? shapesIn(element, { ...reading, place: groupPlace(xfrm, reading.place) })
			: [],
		xml: element,
	};
}

const SHAPES = new Set(Object.keys(NON_VISUAL));

/** The shapes of a shape tree or group, back to front; content in mc:AlternateContent is read from its first mc:Choice. */
function shapesIn(tree: XmlElement, reading: Reading): PptxShape[] {
	return tree.children.flatMap((child) => {
		if (child.name === "mc:AlternateContent")
			return shapesIn(find(child, "mc:Choice") ?? child, reading);
		return SHAPES.has(child.name) ? [shape(child, reading)] : [];
	});
}

/** The shapes of a slide, layout or master part's p:cSld/p:spTree, frames inherited from `parents` (the layout's shapes, then the master's). */
export function readShapes(
	root: XmlElement,
	parents: readonly (readonly PptxShape[])[] = [],
): PptxShape[] {
	const tree = find(root, "p:cSld/p:spTree");
	return tree === undefined ? [] : shapesIn(tree, { place: SLIDE, parents });
}

/** Every shape of `shapes` and of the groups among them, in drawing order. */
export function allShapes(shapes: readonly PptxShape[]): PptxShape[] {
	return shapes.flatMap((each) => [each, ...allShapes(each.children)]);
}
