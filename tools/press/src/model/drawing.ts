import type { PressObject, PressObjectKind, PressWrapping } from "@openware/tool-sdk/headless";
import { turnAngle } from "../shared/turn-angle.ts";
import { alternativeText, isDecorative } from "./alternative-text.ts";
import { keepsRatio } from "./aspect-lock.ts";
import { type BackgroundRemoval, readBackgroundRemoval } from "./background-removal.ts";
import { colourInside, type DrawingContext, type DrawnColour } from "./drawing-colour.ts";
import {
	type DrawnFill,
	type DrawnLine,
	imageOf,
	NO_FILL,
	ownFill,
	readLine,
	referencedFill,
	vectorOf,
} from "./fill.ts";
import { type LinkTarget, readLinkTarget } from "./link-target.ts";
import { type PictureCrop, readCrop } from "./picture-crop.ts";
import { blipOf, type PictureLook, readPictureLook } from "./picture-look.ts";
import { type RelativeSize, readRelativeSize } from "./relative-size.ts";
import { readTextBody, type TextBody } from "./text-body.ts";
import { pointsOf } from "./units.ts";
import { readWrap, type WrapSettings, wrappingOf } from "./wrap-settings.ts";
import {
	booleanAttribute,
	childElements,
	childrenNamed,
	findChild,
	numberAttribute,
	textInside,
	type XmlElement,
} from "./xml.ts";

/** Where one axis of a floating object is measured from. */
export interface AxisPosition {
	/** Its relativeFrom, such as page, margin, column or paragraph. */
	readonly from: string;
	readonly offset: number;
	/** Its wp:align, such as right, in place of the offset. */
	readonly align: string | undefined;
}

/** The text of an object. */
interface ObjectText {
	/** The elements from the drawing down to the w:txbxContent. */
	readonly trail: readonly XmlElement[];
	/** The colour its shape style gives its automatic text. */
	readonly automatic: DrawnColour | undefined;
}

/** An object as the state tells it, but for where it stands, with what drawing it takes. */
export interface Drawing
	extends Pick<PressObject, "name" | "kind" | "width" | "height" | "rotation" | "flipH" | "flipV"> {
	/** The w:drawing, or in a group the element that draws it. */
	readonly element: XmlElement;
	/** The element that holds its name, such as a wp:docPr. */
	readonly names: XmlElement | undefined;
	/** The link on it, or null for none. */
	readonly link: LinkTarget | null;
	readonly wrapping: PressWrapping;
	/** How text goes round it where its wrapping has it do so. */
	readonly wrap: WrapSettings;
	readonly fill: DrawnFill;
	readonly line: DrawnLine;
	/** Its a:prstGeom's prst, such as rect or ellipse. */
	readonly geometry: string;
	/** What its a:avLst adjusts of that, by name. */
	readonly adjustments: Readonly<Record<string, number>>;
	/** The path of the picture it shows. */
	readonly image: string | null;
	/** What changes how that picture looks. */
	readonly look: PictureLook;
	/** What was removed of that picture's background, or null where it shows its own. */
	readonly removal: BackgroundRemoval | null;
	/** The path of the SVG picture that `image` is a copy of, or null for none. */
	readonly vector: string | null;
	/** What its crop cuts off that picture. */
	readonly crop: PictureCrop;
	/** The shares of that picture across and down that its crop leaves. */
	readonly uncropped: { readonly across: number; readonly down: number };
	/** Whether its width and height change in proportion. */
	readonly keepsRatio: boolean;
	/** What its width and height follow on the page, or undefined for sides that keep their length. */
	readonly relativeWidth: RelativeSize | undefined;
	readonly relativeHeight: RelativeSize | undefined;
	readonly altText: string;
	/** Whether it is marked as one that nothing is told of to people who cannot see it. */
	readonly isDecorative: boolean;
	readonly hidden: boolean;
	readonly text: ObjectText | undefined;
	/** How text sits in it. */
	readonly textBody: TextBody;
	/** Its place among the floating objects, the larger ones in front. */
	readonly order: number;
	readonly horizontal: AxisPosition;
	readonly vertical: AxisPosition;
	/** Its corner measured from the outermost object's, in a group. */
	readonly left: number;
	readonly top: number;
	readonly children: readonly Drawing[];
}

const KINDS: Readonly<Record<string, PressObjectKind>> = {
	"pic:pic": "picture",
	"wpg:wgp": "group",
	"wpg:grpSp": "group",
	"wpc:wpc": "canvas",
	"c:chart": "chart",
	"dgm:relIds": "smartart",
	"w14:contentPart": "ink",
};

/** The path to the properties and to the names of each element that draws an object. */
const PATHS: Readonly<Record<string, { properties: string; names: string }>> = {
	"wps:wsp": { properties: "wps:spPr", names: "wps:cNvPr" },
	"pic:pic": { properties: "pic:spPr", names: "pic:nvPicPr/pic:cNvPr" },
	"wpg:wgp": { properties: "wpg:grpSpPr", names: "wpg:cNvPr" },
	"wpg:grpSp": { properties: "wpg:grpSpPr", names: "wpg:cNvPr" },
	"wpg:graphicFrame": { properties: "", names: "wpg:cNvPr" },
	"w14:contentPart": { properties: "", names: "w14:nvContentPartPr/w14:cNvPr" },
};

const CONNECTORS = /^(line|straightConnector|bentConnector|curvedConnector)/;

/** How a group places what it holds. */
interface Scale {
	readonly left: number;
	readonly top: number;
	readonly fromX: number;
	readonly fromY: number;
	readonly x: number;
	readonly y: number;
}

/** The kind of what a wpg:graphicFrame holds, such as a chart in a group. */
function framedKind(frame: XmlElement): PressObjectKind {
	const [content] = childElements(findChild(frame, "a:graphic/a:graphicData"));
	return KINDS[content?.name ?? ""] ?? "other";
}

function kindOf(graphic: XmlElement): PressObjectKind {
	const known = KINDS[graphic.name];
	if (known !== undefined) return known;
	if (graphic.name === "wpg:graphicFrame") return framedKind(graphic);
	if (graphic.name !== "wps:wsp") return "other";
	if (booleanAttribute(findChild(graphic, "wps:cNvSpPr"), "txBox")) return "text-box";
	const preset = findChild(graphic, "wps:spPr/a:prstGeom")?.attributes.prst ?? "";
	const connects = findChild(graphic, "wps:cNvCnPr") !== undefined;
	return connects || CONNECTORS.test(preset) ? "connector" : "shape";
}

function length(holder: XmlElement | undefined, name: string): number {
	return pointsOf(numberAttribute(holder, name, 0));
}

/** Reads the text of the object that the last element of `trail` draws. */
function readText(trail: readonly XmlElement[], context: DrawingContext): ObjectText | undefined {
	const graphic = trail.at(-1);
	const box = findChild(graphic, "wps:txbx");
	const content = findChild(box, "w:txbxContent");
	if (box === undefined || content === undefined) return undefined;
	return {
		trail: [...trail, box, content],
		automatic: colourInside(findChild(graphic, "wps:style/a:fontRef"), context),
	};
}

/** The adjustments of a preset geometry, each a guide with a number of its own. */
function readAdjustments(geometry: XmlElement | undefined): Record<string, number> {
	const guides = childrenNamed(findChild(geometry, "a:avLst"), "a:gd");
	return Object.fromEntries(
		guides.flatMap(({ attributes: { name = "", fmla = "" } }) => {
			const [, value] = /^\s*val\s+(-?\d{1,10})\s*$/.exec(fmla) ?? [];
			return value === undefined ? [] : [[name, Number(value)]];
		}),
	);
}

/** What an element that draws an object says of its look; `trail` leads from the drawing to it. */
function readLook(graphic: XmlElement, trail: readonly XmlElement[], context: DrawingContext) {
	const properties = findChild(graphic, PATHS[graphic.name]?.properties ?? "");
	const frame = findChild(properties, "a:xfrm");
	const style = findChild(graphic, "wps:style");
	const geometry = findChild(properties, "a:prstGeom");
	const isPicture = graphic.name === "pic:pic";
	const crop = readCrop(graphic);
	const turned = numberAttribute(frame, "rot", 0) / 60_000;
	return {
		kind: kindOf(graphic),
		rotation: turnAngle(turned),
		flipH: booleanAttribute(frame, "flipH") ?? false,
		flipV: booleanAttribute(frame, "flipV") ?? false,
		fill:
			ownFill(properties, context) ??
			(isPicture ? NO_FILL : referencedFill(findChild(style, "a:fillRef"), context)),
		line: readLine(findChild(properties, "a:ln"), findChild(style, "a:lnRef"), context),
		geometry: geometry?.attributes.prst ?? "rect",
		adjustments: readAdjustments(geometry),
		image: isPicture ? imageOf(findChild(graphic, "pic:blipFill"), context) : null,
		look: readPictureLook(graphic, context),
		removal: readBackgroundRemoval(blipOf(graphic), context.images),
		vector: isPicture ? vectorOf(findChild(graphic, "pic:blipFill"), context) : null,
		crop,
		uncropped: { across: 1 - crop.left - crop.right, down: 1 - crop.top - crop.bottom },
		text: readText(trail, context),
		textBody: readTextBody(findChild(graphic, "wps:bodyPr")),
	};
}

function scaleOf(frame: XmlElement | undefined, corner: { left: number; top: number }): Scale {
	const outer = findChild(frame, "a:ext");
	const origin = findChild(frame, "a:chOff");
	const inner = findChild(frame, "a:chExt");
	const ratio = (name: string) => {
		const inside = numberAttribute(inner, name, 0);
		return inside === 0 ? 1 : numberAttribute(outer, name, 0) / inside;
	};
	const from = { fromX: length(origin, "x"), fromY: length(origin, "y") };
	return { ...corner, ...from, x: ratio("cx"), y: ratio("cy") };
}

/** The link on an object whose name an element holds. */
function readLink(names: XmlElement | undefined, { links }: DrawingContext): LinkTarget | null {
	const link = findChild(names, "a:hlinkClick");
	if (link === undefined) return null;
	const { "r:id": id = "", tooltip } = link.attributes;
	return readLinkTarget({ target: links.get(id), tooltip });
}

/** The names of an object, whether it is hidden and the link on it. */
function readNames(names: XmlElement | undefined, context: DrawingContext) {
	return {
		names,
		link: readLink(names, context),
		name: names?.attributes.name ?? "",
		altText: alternativeText(names),
		isDecorative: isDecorative(names),
		hidden: booleanAttribute(names, "hidden") ?? false,
	};
}

type Outer = Pick<Drawing, "wrapping" | "wrap" | "order" | "horizontal" | "vertical">;

function readChild(graphic: XmlElement, scale: Scale, around: Around): Drawing {
	const paths = PATHS[graphic.name];
	const frame =
		findChild(graphic, `${paths?.properties}/a:xfrm`) ??
		findChild(graphic, "wpg:xfrm") ??
		findChild(graphic, "w14:xfrm");
	const corner = {
		left: scale.left + (length(findChild(frame, "a:off"), "x") - scale.fromX) * scale.x,
		top: scale.top + (length(findChild(frame, "a:off"), "y") - scale.fromY) * scale.y,
	};
	const inner = scaleOf(frame, corner);
	const nested = { ...inner, x: inner.x * scale.x, y: inner.y * scale.y };
	const trail = [...around.trail, graphic];
	const isGroup = kindOf(graphic) === "group";
	return {
		...readLook(graphic, trail, around.context),
		...readNames(findChild(graphic, paths?.names ?? ""), around.context),
		...around.outer,
		...corner,
		element: graphic,
		keepsRatio: keepsRatio(undefined, graphic),
		relativeWidth: undefined,
		relativeHeight: undefined,
		width: length(findChild(frame, "a:ext"), "cx") * scale.x,
		height: length(findChild(frame, "a:ext"), "cy") * scale.y,
		children: isGroup ? readChildren(graphic, nested, { ...around, trail }) : [],
	};
}

interface Around {
	readonly outer: Outer;
	readonly context: DrawingContext;
	/** The elements from the drawing down to the group. */
	readonly trail: readonly XmlElement[];
}

function readChildren(group: XmlElement, scale: Scale, around: Around): Drawing[] {
	return childElements(group).flatMap((child) => {
		if (child.name === "mc:AlternateContent") {
			const choice = findChild(child, "mc:Choice");
			if (choice === undefined) return [];
			return readChildren(choice, scale, { ...around, trail: [...around.trail, child, choice] });
		}
		return Object.hasOwn(PATHS, child.name) ? [readChild(child, scale, around)] : [];
	});
}

function readPosition(frame: XmlElement, axis: "H" | "V"): AxisPosition {
	const position = findChild(frame, `wp:position${axis}`);
	const align = findChild(position, "wp:align");
	const offset = Number.parseFloat(textInside(findChild(position, "wp:posOffset")));
	return {
		from: position?.attributes.relativeFrom ?? "page",
		offset: Number.isFinite(offset) ? pointsOf(offset) : 0,
		align: align === undefined ? undefined : textInside(align).trim(),
	};
}

/** The elements from a drawing down to the one that draws its object. */
export function graphicTrail(drawing: XmlElement): XmlElement[] {
	const trail = [drawing];
	for (const step of ["", "a:graphic", "a:graphicData", "", "mc:Choice", ""]) {
		const parent = trail.at(-1);
		const next = step === "" ? childElements(parent)[0] : findChild(parent, step);
		if (next === undefined) break;
		trail.push(next);
		if (parent?.name === "a:graphicData" && next.name !== "mc:AlternateContent") break;
	}
	return trail;
}

/** Reads the object of a w:drawing, or undefined when it holds none. */
export function readDrawing(drawing: XmlElement, context: DrawingContext): Drawing | undefined {
	const trail = graphicTrail(drawing);
	const [, frame] = trail;
	const graphic = trail.at(-1);
	if (frame === undefined || graphic === undefined) return undefined;
	const look = readLook(graphic, trail, context);
	const outer: Outer = {
		wrapping: wrappingOf(frame),
		wrap: readWrap(frame),
		order: numberAttribute(frame, "relativeHeight", 0),
		horizontal: readPosition(frame, "H"),
		vertical: readPosition(frame, "V"),
	};
	const scale = scaleOf(findChild(graphic, "wpg:grpSpPr/a:xfrm"), { left: 0, top: 0 });
	const holds = look.kind === "group" || look.kind === "canvas";
	return {
		...look,
		...readNames(findChild(frame, "wp:docPr"), context),
		...outer,
		element: drawing,
		keepsRatio: keepsRatio(frame, graphic),
		relativeWidth: readRelativeSize(frame, "H"),
		relativeHeight: readRelativeSize(frame, "V"),
		left: 0,
		top: 0,
		width: length(findChild(frame, "wp:extent"), "cx"),
		height: length(findChild(frame, "wp:extent"), "cy"),
		children: holds ? readChildren(graphic, scale, { outer, context, trail }) : [],
	};
}

/** The paths of the picture that an object shows or that fills it, the best first where the file has a copy of it. */
export function shownImages({
	vector,
	image,
	fill,
}: Pick<Drawing, "vector" | "image" | "fill">): string[] {
	return [vector, image ?? fill.image].filter((path) => path !== null);
}

/** The kinds of object that Press shows only the place of so far. */
const PLACES: ReadonlySet<string> = new Set(["chart", "smartart", "ink", "other"]);

/** Whether only the place of an object is shown, with its name. */
export function isPlaceOnly({ kind }: Drawing): boolean {
	return PLACES.has(kind);
}

/** The kinds of object that do not turn. */
const LEVEL: ReadonlySet<string> = new Set(["chart", "smartart", "canvas", "other"]);

/** Whether an object can be turned and mirrored. */
export function canTurn({ kind }: Pick<Drawing, "kind">): boolean {
	return !LEVEL.has(kind);
}

/** The object with a name in a drawing, which is itself or one inside it. */
export function drawingNamed(drawing: Drawing, name: string): Drawing | undefined {
	if (drawing.name === name) return drawing;
	const holder = drawing.children.find((child) => holdsObject(child, name));
	return holder && drawingNamed(holder, name);
}

/** Whether an object has a name, or one inside it does. */
export function holdsObject(drawing: Drawing, name: string | undefined): boolean {
	return drawing.name === name || drawing.children.some((child) => holdsObject(child, name));
}
