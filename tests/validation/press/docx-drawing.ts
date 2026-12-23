import type { PressIn } from "../../../packages/tool-sdk/src/headless/index.ts";
import {
	type DrawingFill,
	type DrawingLine,
	type DrawingStyleRef,
	fillIn,
	lineIn,
	styleRef,
} from "../../harness/office/drawing.ts";
import { EMU_PER_POINT, type OoxmlPackage } from "../../harness/office/package.ts";
import { descendants, find, numberAt, textIn, type XmlElement } from "../../harness/office/xml.ts";
import type { DocxText } from "./docx-text.ts";

// The drawings of a .docx file, in line (wp:inline) and floating (wp:anchor), with what a
// wps:wsp, pic:pic, group, canvas, chart or SmartArt graphic in them holds. Lengths are points.

/** Where one axis of a floating drawing is measured from. */
export interface DocxPosition {
	/** relativeFrom, such as page, margin, column or paragraph. */
	readonly from: string;
	/** wp:posOffset in points, or null. */
	readonly offset: number | null;
	/** wp:align, such as right, or null. */
	readonly align: string | null;
	/** wp14:pctPosHOffset or wp14:pctPosVOffset in percent, or null. */
	readonly percent: number | null;
}

export interface DocxObject {
	readonly id: number;
	/** wp:docPr's name, or the wps:cNvPr's, pic:cNvPr's or wpg:cNvPr's of one in a group. */
	readonly name: string;
	readonly kind:
		| "shape"
		| "text-box"
		| "connector"
		| "picture"
		| "group"
		| "canvas"
		| "chart"
		| "smartart"
		| "ink"
		| "other";
	/** As the state names it: in-line for a wp:inline, behind and in-front for wp:wrapNone. */
	readonly wrapping: string;
	/** Its place in the text: of its character in line, or of its anchor. */
	readonly anchor: {
		readonly in: PressIn | null;
		readonly paragraph: number;
		readonly offset: number;
	};
	/** Points from the page's corner when both positions are offsets from the page, else null; of one in a group or canvas, from the outermost one's corner. */
	readonly left: number | null;
	readonly top: number | null;
	readonly width: number;
	readonly height: number;
	/** What each axis is measured from; null for one in line or in a group. */
	readonly horizontal: DocxPosition | null;
	readonly vertical: DocxPosition | null;
	readonly rotation: number;
	readonly flipH: boolean;
	readonly flipV: boolean;
	/** wp:docPr's descr and title, empty when it has none, and hidden. */
	readonly altText: string;
	readonly title: string;
	readonly hidden: boolean;
	/** a:prstGeom's prst, custom for a:custGeom, or null. */
	readonly geometry: string | null;
	/** Its own fill, line and effects, null or empty when it sets none. */
	readonly fill: DrawingFill | null;
	readonly line: DrawingLine | null;
	readonly effects: readonly string[];
	/** Its wps:style's references, or null. */
	readonly style: {
		readonly line: DrawingStyleRef | null;
		readonly fill: DrawingStyleRef | null;
		readonly effect: DrawingStyleRef | null;
		readonly font: DrawingStyleRef | null;
	} | null;
	/** Its wps:bodyPr's attributes, such as lIns or anchor. */
	readonly body: Readonly<Record<string, string>>;
	/** Its w:txbxContent, or null. */
	readonly text: DocxText | null;
	/** The part it shows: a picture's media, a chart's chart part or a SmartArt graphic's data part; null for others. */
	readonly part: string | null;
	/** What a group or canvas holds, back to front. */
	readonly children: readonly DocxObject[];
	/** The wp:inline or wp:anchor, or in a group its own element. */
	readonly xml: XmlElement;
	/** The element that draws it, such as wps:wsp, pic:pic, wpg:wgp or c:chart. */
	readonly graphic: XmlElement;
}

/** What reading a drawing needs of the text it is in. */
export interface DrawingContext {
	readonly pack: OoxmlPackage;
	/** The part it is in, whose relationships its ids name. */
	readonly part: string;
	readonly anchor: DocxObject["anchor"];
	/** For what a group or canvas holds, how the group is wrapped. */
	readonly wrapping?: string;
	/** Reads the text of a w:txbxContent. */
	readText(content: XmlElement, place: PressIn): DocxText;
}

const flag = (value: string | undefined) => value === "1" || value === "true";
const points = (element: XmlElement | undefined, name: string) =>
	(numberAt(element, name) ?? 0) / EMU_PER_POINT;

const KINDS: Record<string, DocxObject["kind"]> = {
	"pic:pic": "picture",
	"wpg:wgp": "group",
	"wpg:grpSp": "group",
	"wpc:wpc": "canvas",
	"c:chart": "chart",
	"dgm:relIds": "smartart",
	"w14:contentPart": "ink",
};
const CONNECTORS = /^(line|straightConnector|bentConnector|curvedConnector)/;

function kindOf(graphic: XmlElement): DocxObject["kind"] {
	const known = KINDS[graphic.name];
	if (known !== undefined) return known;
	if (graphic.name !== "wps:wsp") return "other";
	if (flag(find(graphic, "wps:cNvSpPr")?.attributes.txBox)) return "text-box";
	const preset = find(graphic, "wps:spPr/a:prstGeom")?.attributes.prst ?? "";
	return find(graphic, "wps:cNvCnPr") || CONNECTORS.test(preset) ? "connector" : "shape";
}

const PROPERTIES: Record<string, string> = {
	"wps:wsp": "wps:spPr",
	"pic:pic": "pic:spPr",
	"wpg:wgp": "wpg:grpSpPr",
	"wpg:grpSp": "wpg:grpSpPr",
};
const NAMES: Record<string, string> = {
	"wps:wsp": "wps:cNvPr",
	"pic:pic": "pic:nvPicPr/pic:cNvPr",
	"wpg:grpSp": "wpg:cNvPr",
	"wpg:graphicFrame": "wpg:cNvPr",
	"w14:contentPart": "w14:nvContentPartPr/w14:cNvPr",
};

function partOf(graphic: XmlElement, { pack, part }: DrawingContext): string | null {
	const ids = [
		find(graphic, "pic:blipFill/a:blip")?.attributes["r:embed"],
		graphic.name === "c:chart" ? graphic.attributes["r:id"] : undefined,
		graphic.attributes["r:dm"],
	];
	const id = ids.find((each) => each !== undefined);
	return id === undefined ? null : (pack.related(part, id) ?? null);
}

function styleOf(graphic: XmlElement): DocxObject["style"] {
	const style = find(graphic, "wps:style");
	if (style === undefined) return null;
	return {
		line: styleRef(style, "a:lnRef"),
		fill: styleRef(style, "a:fillRef"),
		effect: styleRef(style, "a:effectRef"),
		font: styleRef(style, "a:fontRef"),
	};
}

/** What a drawing's own element says of its look, the same in line, floating and in a group. */
function look(graphic: XmlElement, name: string, context: DrawingContext) {
	const properties = find(graphic, PROPERTIES[graphic.name] ?? "");
	const xfrm = find(properties, "a:xfrm");
	const custom = find(properties, "a:custGeom") ? "custom" : null;
	const content = find(graphic, "wps:txbx/w:txbxContent");
	return {
		kind: kindOf(graphic),
		anchor: context.anchor,
		rotation: ((((numberAt(xfrm, "rot") ?? 0) / 60_000) % 360) + 360) % 360,
		flipH: flag(xfrm?.attributes.flipH),
		flipV: flag(xfrm?.attributes.flipV),
		geometry: find(properties, "a:prstGeom")?.attributes.prst ?? custom,
		fill: fillIn(properties),
		line: lineIn(properties),
		effects: (find(properties, "a:effectLst")?.children ?? []).map((effect) => effect.name),
		style: styleOf(graphic),
		body: find(graphic, "wps:bodyPr")?.attributes ?? {},
		text: content === undefined ? null : context.readText(content, { object: name }),
		part: partOf(graphic, context),
		graphic,
	};
}

/** How a group places what it holds: the group's corner, its children's origin and the scale between them. */
interface Scale {
	readonly left: number;
	readonly top: number;
	readonly fromX: number;
	readonly fromY: number;
	readonly x: number;
	readonly y: number;
}

function scaleOf(xfrm: XmlElement | undefined, at: { left: number; top: number }): Scale {
	const [ext, off, inner] = ["a:ext", "a:chOff", "a:chExt"].map((name) => find(xfrm, name));
	const ratio = (name: string) => {
		const [outside, inside] = [numberAt(ext, name) ?? 0, numberAt(inner, name) ?? 0];
		return inside === 0 ? 1 : outside / inside;
	};
	return {
		...at,
		fromX: points(off, "x"),
		fromY: points(off, "y"),
		x: ratio("cx"),
		y: ratio("cy"),
	};
}

const DRAWN = ["wps:wsp", "pic:pic", "wpg:wgp", "wpg:grpSp", "wpg:graphicFrame", "w14:contentPart"];

function childrenOf(group: XmlElement, scale: Scale, context: DrawingContext): DocxObject[] {
	return group.children.flatMap((child): DocxObject[] => {
		if (child.name === "mc:AlternateContent") {
			const choice = find(child, "mc:Choice");
			return choice === undefined ? [] : childrenOf(choice, scale, context);
		}
		return DRAWN.includes(child.name) ? [childObject(child, scale, context)] : [];
	});
}

function childObject(graphic: XmlElement, scale: Scale, context: DrawingContext): DocxObject {
	const names = find(graphic, NAMES[graphic.name] ?? "wpg:cNvPr");
	const name = names?.attributes.name ?? "";
	const xfrm =
		find(graphic, `${PROPERTIES[graphic.name] ?? ""}/a:xfrm`) ??
		find(graphic, "wpg:xfrm") ??
		find(graphic, "w14:xfrm");
	const [off, ext] = [find(xfrm, "a:off"), find(xfrm, "a:ext")];
	const left = scale.left + (points(off, "x") - scale.fromX) * scale.x;
	const top = scale.top + (points(off, "y") - scale.fromY) * scale.y;
	const inner = scaleOf(xfrm, { left, top });
	const nested = { ...inner, x: inner.x * scale.x, y: inner.y * scale.y };
	return {
		...look(graphic, name, context),
		...{ left, top, horizontal: null, vertical: null },
		wrapping: context.wrapping ?? "in-line",
		id: numberAt(names, "id") ?? 0,
		name,
		width: points(ext, "cx") * scale.x,
		height: points(ext, "cy") * scale.y,
		altText: names?.attributes.descr ?? "",
		title: names?.attributes.title ?? "",
		hidden: flag(names?.attributes.hidden),
		children: KINDS[graphic.name] === "group" ? childrenOf(graphic, nested, context) : [],
		xml: graphic,
	};
}

function positionOf(anchor: XmlElement, axis: "H" | "V"): DocxPosition | null {
	const position = find(anchor, `wp:position${axis}`);
	if (position === undefined) return null;
	const written = (name: string) => {
		const found = descendants(position, name)[0];
		return found === undefined ? null : textIn(found).trim();
	};
	const [offset, percent] = [written("wp:posOffset"), written(`wp14:pctPos${axis}Offset`)];
	return {
		from: position.attributes.relativeFrom ?? "",
		offset: offset === null ? null : Number(offset) / EMU_PER_POINT,
		align: written("wp:align"),
		percent: percent === null ? null : Number(percent) / 1000,
	};
}

const WRAPS: Record<string, string> = {
	"wp:wrapSquare": "square",
	"wp:wrapTight": "tight",
	"wp:wrapThrough": "through",
	"wp:wrapTopAndBottom": "top-and-bottom",
};

function wrappingOf(frame: XmlElement): string {
	if (frame.name === "wp:inline") return "in-line";
	const wrap = frame.children.find((child) => WRAPS[child.name] !== undefined);
	if (wrap !== undefined) return WRAPS[wrap.name] ?? "";
	return flag(frame.attributes.behindDoc) ? "behind" : "in-front";
}

/** The element that draws a drawing: its a:graphicData's only child, from mc:Choice when that is one. */
function graphicOf(frame: XmlElement): XmlElement {
	const data = find(frame, "a:graphic/a:graphicData");
	const only = data?.children[0];
	return find(only, "mc:Choice")?.children[0] ?? only ?? frame;
}

/** The object of a w:drawing, read from its wp:inline or wp:anchor. */
export function readDrawing(frame: XmlElement, context: DrawingContext): DocxObject {
	const names = find(frame, "wp:docPr");
	const name = names?.attributes.name ?? "";
	const extent = find(frame, "wp:extent");
	const graphic = graphicOf(frame);
	const [horizontal, vertical] = [positionOf(frame, "H"), positionOf(frame, "V")];
	const onPage = horizontal?.from === "page" && vertical?.from === "page";
	const wrapping = wrappingOf(frame);
	const holds = ["group", "canvas"].includes(kindOf(graphic));
	const scale = scaleOf(find(graphic, "wpg:grpSpPr/a:xfrm"), { left: 0, top: 0 });
	return {
		...look(graphic, name, context),
		id: numberAt(names, "id") ?? 0,
		name,
		wrapping,
		left: onPage ? horizontal.offset : null,
		top: onPage ? vertical.offset : null,
		width: points(extent, "cx"),
		height: points(extent, "cy"),
		horizontal,
		vertical,
		altText: names?.attributes.descr ?? "",
		title: names?.attributes.title ?? "",
		hidden: flag(names?.attributes.hidden),
		children: holds ? childrenOf(graphic, scale, { ...context, wrapping }) : [],
		xml: frame,
	};
}

/** Every object of `objects` and of the groups and canvases among them. */
export function allObjects(objects: readonly DocxObject[]): DocxObject[] {
	return objects.flatMap((object) => [object, ...allObjects(object.children)]);
}
