import type { SlidesObjectKind } from "@openware/tool-sdk/headless";
import { t } from "../text.ts";
import type { DrawingContext } from "./colour.ts";
import { type DrawnFill, imageOf, NO_FILL, referencedFill, shapeFill } from "./fill.ts";
import { type DrawnLine, readLine } from "./line.ts";
import {
	identityOf,
	isTitle,
	layoutPlaceholder,
	masterPlaceholder,
	membersOf,
	type Placeholder,
	placeholderOf,
	shapesOf,
} from "./placeholder.ts";
import { type DrawnText, fontReferenceStyle, readText } from "./text.ts";
import { type Point, withinTurn } from "./turn-point.ts";
import { pointsOf } from "./units.ts";
import {
	booleanAttribute,
	childElements,
	childrenNamed,
	findChild,
	numberAttribute,
	type XmlElement,
} from "./xml.ts";

interface Frame {
	readonly left: number;
	readonly top: number;
	readonly width: number;
	readonly height: number;
}

/** A preset geometry: its a:prstGeom name, and the values of its adjustments by name. */
interface Geometry {
	readonly preset: string;
	readonly adjustments: Readonly<Record<string, number>>;
}

/** An object of a slide, layout or master as the state tells it, with what drawing it takes. */
export interface DrawnObject extends Frame {
	/** Its name, which no other object of the slide has. */
	readonly name: string;
	/** The element it was read from. */
	readonly source: XmlElement;
	readonly kind: SlidesObjectKind;
	/** Its placeholder's type as p:ph names it, or null for an object that is no placeholder. */
	readonly placeholder: string | null;
	readonly rotation: number;
	readonly flipH: boolean;
	readonly flipV: boolean;
	/** Whether the groups holding it mirror it, so that its file's angle turns it the other way. */
	readonly isMirrored: boolean;
	/** How many times larger than in its file the groups holding it draw it, below 0 where they mirror it. */
	readonly groupScale: Point;
	readonly hidden: boolean;
	readonly fill: DrawnFill;
	readonly line: DrawnLine;
	readonly text: DrawnText | null;
	readonly children: readonly DrawnObject[];
	readonly geometry: Geometry;
	/** The path of a picture's image. */
	readonly image: string | null;
}

/** A slide, layout or master part with what its objects take their formatting from. */
export interface Sheet {
	readonly root: XmlElement;
	/** The layout its placeholders follow; undefined for a layout or master. */
	readonly layout: XmlElement | undefined;
	/** The master its placeholders follow; undefined for a master. */
	readonly master: XmlElement | undefined;
	readonly context: DrawingContext;
	/** The master's p:txStyles. */
	readonly textStyles: XmlElement | undefined;
	/** The presentation's p:defaultTextStyle. */
	readonly defaultStyle: XmlElement | undefined;
	/** The slide's position, from 1. */
	readonly number: number;
}

/** How a group's own coordinates lie on the slide: scaled, then moved, in points. A scale below 0 mirrors them, as in a flipped group. */
interface Mapping {
	readonly scaleX: number;
	readonly scaleY: number;
	readonly left: number;
	readonly top: number;
}

const ON_SLIDE: Mapping = { scaleX: 1, scaleY: 1, left: 0, top: 0 };
const RECTANGLE: Geometry = { preset: "rect", adjustments: {} };

/** What a graphic frame holds, by the last word of its a:graphicData's uri. */
const GRAPHICS: Readonly<Record<string, SlidesObjectKind>> = {
	table: "table",
	chart: "chart",
	chartex: "chart",
	diagram: "smartart",
};

function pictureKind(shape: XmlElement): SlidesObjectKind {
	const properties = findChild(identityOf(shape), "p:nvPr");
	if (findChild(properties, "a:videoFile") !== undefined) return "video";
	return findChild(properties, "a:audioFile") === undefined ? "picture" : "audio";
}

function objectKind(shape: XmlElement): SlidesObjectKind {
	switch (shape.name) {
		case "p:sp": {
			const box = findChild(shape, "p:nvSpPr/p:cNvSpPr");
			return booleanAttribute(box, "txBox") ? "text-box" : "shape";
		}
		case "p:cxnSp":
			return "connector";
		case "p:pic":
			return pictureKind(shape);
		case "p:grpSp":
			return "group";
		case "p:graphicFrame": {
			const uri = findChild(shape, "a:graphic/a:graphicData")?.attributes.uri ?? "";
			return GRAPHICS[uri.split("/").at(-1) ?? ""] ?? "other";
		}
		default:
			return "other";
	}
}

/** The shape to read: itself, or the one that an mc:AlternateContent offers first. */
export function chosenShape(shape: XmlElement): XmlElement {
	if (shape.name !== "mc:AlternateContent") return shape;
	const offered = childElements(shape).flatMap(childElements);
	return offered.find((each) => identityOf(each) !== undefined) ?? shape;
}

/** The element holding a shape's frame, fill and geometry. */
function propertiesOf(shape: XmlElement | undefined): XmlElement | undefined {
	return findChild(shape, shape?.name === "p:grpSp" ? "p:grpSpPr" : "p:spPr");
}

/** An object's a:xfrm: its own, or the one of the first placeholder it follows that has one. */
function transformOf(followed: readonly XmlElement[]): XmlElement | undefined {
	for (const shape of followed) {
		const transform = findChild(propertiesOf(shape), "a:xfrm") ?? findChild(shape, "p:xfrm");
		if (transform !== undefined) return transform;
	}
	return undefined;
}

function readFrame(transform: XmlElement | undefined, mapping: Mapping): Frame {
	const [offset, extent] = [findChild(transform, "a:off"), findChild(transform, "a:ext")];
	const x = mapping.left + pointsOf(numberAttribute(offset, "x", 0)) * mapping.scaleX;
	const y = mapping.top + pointsOf(numberAttribute(offset, "y", 0)) * mapping.scaleY;
	const across = pointsOf(numberAttribute(extent, "cx", 0)) * mapping.scaleX;
	const down = pointsOf(numberAttribute(extent, "cy", 0)) * mapping.scaleY;
	return {
		left: Math.min(x, x + across),
		top: Math.min(y, y + down),
		width: Math.abs(across),
		height: Math.abs(down),
	};
}

/** How an object is turned and flipped as it is drawn, in groups that may mirror it. */
function readTurn(
	transform: XmlElement | undefined,
	{ scaleX, scaleY }: Mapping,
): Pick<DrawnObject, "rotation" | "flipH" | "flipV" | "isMirrored" | "groupScale"> {
	const degrees = numberAttribute(transform, "rot", 0) / 60_000;
	const [mirrorsAcross, mirrorsDown] = [scaleX < 0, scaleY < 0];
	const isMirrored = mirrorsAcross !== mirrorsDown;
	return {
		rotation: withinTurn(isMirrored ? -degrees : degrees),
		flipH: (booleanAttribute(transform, "flipH") ?? false) !== mirrorsAcross,
		flipV: (booleanAttribute(transform, "flipV") ?? false) !== mirrorsDown,
		isMirrored,
		groupScale: { x: scaleX, y: scaleY },
	};
}

/** How the coordinates of the objects inside a group lie on the slide. */
function childMapping(
	transform: XmlElement | undefined,
	frame: Frame,
	{ flipH, flipV }: Pick<DrawnObject, "flipH" | "flipV">,
): Mapping {
	const [offset, extent] = [findChild(transform, "a:chOff"), findChild(transform, "a:chExt")];
	const width = pointsOf(numberAttribute(extent, "cx", 0));
	const height = pointsOf(numberAttribute(extent, "cy", 0));
	const scaleX = (width === 0 ? 1 : frame.width / width) * (flipH ? -1 : 1);
	const scaleY = (height === 0 ? 1 : frame.height / height) * (flipV ? -1 : 1);
	const startX = flipH ? frame.left + frame.width : frame.left;
	const startY = flipV ? frame.top + frame.height : frame.top;
	return {
		scaleX,
		scaleY,
		left: startX - pointsOf(numberAttribute(offset, "x", 0)) * scaleX,
		top: startY - pointsOf(numberAttribute(offset, "y", 0)) * scaleY,
	};
}

/** A guide's value when its formula is a plain number, as an adjustment's is. */
function adjustment(guide: XmlElement): readonly [string, number] | undefined {
	const value = /^val (-?\d+)$/.exec(guide.attributes.fmla ?? "")?.[1];
	return value === undefined ? undefined : [guide.attributes.name ?? "", Number(value)];
}

function readGeometry(followed: readonly XmlElement[]): Geometry {
	for (const shape of followed) {
		const preset = findChild(propertiesOf(shape), "a:prstGeom");
		if (preset === undefined) continue;
		const guides = childrenNamed(findChild(preset, "a:avLst"), "a:gd");
		return {
			preset: preset.attributes.prst ?? "rect",
			adjustments: Object.fromEntries(guides.map(adjustment).filter((each) => each !== undefined)),
		};
	}
	return RECTANGLE;
}

function readFill(followed: readonly XmlElement[], sheet: Sheet): DrawnFill {
	for (const shape of followed) {
		const fill = shapeFill(shape, propertiesOf(shape), sheet.context);
		if (fill !== undefined) return fill;
	}
	const reference = findChild(followed[0], "p:style/a:fillRef");
	return reference === undefined ? NO_FILL : referencedFill(reference, sheet.context);
}

function lineOf(followed: readonly XmlElement[], sheet: Sheet): DrawnLine {
	const lines = followed.map((shape) => findChild(propertiesOf(shape), "a:ln"));
	const own = lines.find((line) => line !== undefined);
	return readLine(own, findChild(followed[0], "p:style/a:lnRef"), sheet.context);
}

/** The master's text style for an object: the title's, the body's or other text's. */
function masterStyle(placeholder: Placeholder | null, sheet: Sheet): XmlElement | undefined {
	if (placeholder === null) return findChild(sheet.textStyles, "p:otherStyle");
	const isBody = !isTitle(placeholder) && !["dt", "ftr", "sldNum"].includes(placeholder.type);
	const kind = isBody ? "p:bodyStyle" : "p:otherStyle";
	return findChild(sheet.textStyles, isTitle(placeholder) ? "p:titleStyle" : kind);
}

/** The list styles that apply to an object's text, the closest first. */
function stylesFor(
	followed: readonly XmlElement[],
	placeholder: Placeholder | null,
	sheet: Sheet,
): XmlElement[] {
	const [own, ...inherited] = followed.map((shape) => findChild(shape, "p:txBody/a:lstStyle"));
	const reference = findChild(followed[0], "p:style/a:fontRef");
	const styles = [
		own,
		reference === undefined ? undefined : fontReferenceStyle(reference),
		...inherited,
		masterStyle(placeholder, sheet),
		sheet.defaultStyle,
	];
	return styles.filter((style) => style !== undefined);
}

function textOf(
	followed: readonly XmlElement[],
	placeholder: Placeholder | null,
	sheet: Sheet,
): DrawnText | null {
	if (followed[0]?.name !== "p:sp") return null;
	return readText(findChild(followed[0], "p:txBody"), {
		colours: sheet.context,
		styles: stylesFor(followed, placeholder, sheet),
		bodies: followed.flatMap((shape) => childrenNamed(findChild(shape, "p:txBody"), "a:bodyPr")),
		slideNumber: sheet.number,
	});
}

/** A shape, then the layout's and master's placeholders that it follows. */
function followedShapes(
	shape: XmlElement,
	placeholder: Placeholder | null,
	sheet: Sheet,
): XmlElement[] {
	if (placeholder === null) return [shape];
	const onLayout = layoutPlaceholder(sheet.layout, placeholder);
	const layoutKind = onLayout === undefined ? placeholder : placeholderOf(onLayout);
	const onMaster = masterPlaceholder(sheet.master, layoutKind ?? placeholder);
	return [shape, onLayout, onMaster].filter((each) => each !== undefined);
}

function readObject(given: XmlElement, sheet: Sheet, mapping: Mapping): DrawnObject {
	const shape = chosenShape(given);
	const identity = findChild(identityOf(shape), "p:cNvPr");
	const placeholder = placeholderOf(shape);
	const followed = followedShapes(shape, placeholder, sheet);
	const transform = transformOf(followed);
	const frame = readFrame(transform, mapping);
	const turn = readTurn(transform, mapping);
	const kind = objectKind(shape);
	const inside = kind === "group" ? childMapping(transform, frame, turn) : mapping;
	const members = kind === "group" ? membersOf(shape) : [];
	return {
		name: identity?.attributes.name ?? "",
		source: shape,
		kind,
		placeholder: placeholder?.type ?? null,
		...frame,
		...turn,
		hidden: booleanAttribute(identity, "hidden") ?? false,
		fill: readFill(followed, sheet),
		line: lineOf(followed, sheet),
		text: textOf(followed, placeholder, sheet),
		children: members.map((member) => readObject(member, sheet, inside)),
		geometry: readGeometry(followed),
		image: imageOf(findChild(shape, "p:blipFill"), sheet.context),
	};
}

/** The objects with a name each, as a file may give several objects one name, or an object none. `used` counts the objects that wanted each name. */
function withOwnNames(objects: readonly DrawnObject[], used: Map<string, number>): DrawnObject[] {
	const ownName = (wanted: string): string => {
		const count = (used.get(wanted) ?? 0) + 1;
		used.set(wanted, count);
		return count === 1 ? wanted : ownName(`${wanted} (${count})`);
	};
	return objects.map((object) => ({
		...object,
		name: ownName(object.name || t("object.unnamed")),
		children: withOwnNames(object.children, used),
	}));
}

/** The objects of a slide, layout or master, back to front. */
export function readObjects(sheet: Sheet): DrawnObject[] {
	const objects = shapesOf(sheet.root).map((shape) => readObject(shape, sheet, ON_SLIDE));
	return withOwnNames(objects, new Map());
}
