import type { SlidesObjectKind } from "@openware/tool-sdk/headless";
import { t } from "../text.ts";
import type { Bevel } from "./bevel.ts";
import type { DrawingContext } from "./colour.ts";
import { type Crop, readCrop } from "./crop.ts";
import { bevelOf } from "./depth.ts";
import { type DrawnFill, imageOf, NO_FILL, referencedFill, shapeFill } from "./fill.ts";
import { type ImageAdjustments, readImageAdjustments } from "./image-adjustments.ts";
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
import {
	childMapping,
	type Frame,
	type Mapping,
	ON_SLIDE,
	propertiesOf,
	readFrame,
	readTurn,
	type Turn,
	transformOf,
} from "./read-transform.ts";
import { type DrawnTable, readTable } from "./table.ts";
import { type DrawnText, fontReferenceStyle, readText } from "./text.ts";
import {
	type DrawnEffects,
	effectStyleOf,
	effectsOfObject,
	readEffects,
} from "./visual-effects.ts";
import {
	booleanAttribute,
	childElements,
	childrenNamed,
	findChild,
	type XmlElement,
} from "./xml.ts";

/** The shape of an object: its a:prstGeom name and the values of its adjustments by name, or for one of its own its a:custGeom. */
interface Geometry {
	readonly preset: string;
	readonly adjustments: Readonly<Record<string, number>>;
	readonly custom?: XmlElement;
}

/** An object of a slide, layout or master as the state tells it, with what drawing it takes. */
export interface DrawnObject extends Frame, Turn {
	/** Its name, which no other object of the slide has. */
	readonly name: string;
	/** The element it was read from. */
	readonly source: XmlElement;
	readonly kind: SlidesObjectKind;
	/** Its placeholder's type as p:ph names it, or null for an object that is no placeholder. */
	readonly placeholder: string | null;
	readonly hidden: boolean;
	readonly fill: DrawnFill;
	readonly line: DrawnLine;
	readonly effects: DrawnEffects;
	/** The bevel of its front, or null for one without. */
	readonly bevel: Bevel | null;
	readonly text: DrawnText | null;
	readonly children: readonly DrawnObject[];
	/** What a table holds; null for any other object. */
	readonly table: DrawnTable | null;
	readonly geometry: Geometry;
	/** The path of a picture's image. */
	readonly image: string | null;
	/** How a picture's image is cropped. */
	readonly crop: Crop;
	/** How a picture's image is changed as it is drawn. */
	readonly imageAdjustments: ImageAdjustments;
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
	/** The presentation's a:tblStyleLst. */
	readonly tableStyles?: XmlElement | undefined;
	/** The slide's position, from 1. */
	readonly number: number;
}

const RECTANGLE: Geometry = { preset: "rect", adjustments: {} };
/** What stands for the preset of a shape that has a geometry of its own. */
const CUSTOM = "custom";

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

/** A guide's value when its formula is a plain number, as an adjustment's is. */
function adjustment(guide: XmlElement): readonly [string, number] | undefined {
	const value = /^val (-?\d+)$/.exec(guide.attributes.fmla ?? "")?.[1];
	return value === undefined ? undefined : [guide.attributes.name ?? "", Number(value)];
}

function readGeometry(followed: readonly XmlElement[]): Geometry {
	for (const shape of followed) {
		const custom = findChild(propertiesOf(shape), "a:custGeom");
		if (custom !== undefined) return { preset: CUSTOM, adjustments: {}, custom };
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

/** The fill of an object: its own, that of its style, or that of a placeholder it follows. */
function readFill([shape, ...inherited]: readonly XmlElement[], sheet: Sheet): DrawnFill {
	const given = (each: XmlElement) => shapeFill(each, propertiesOf(each), sheet.context);
	const own = shape && given(shape);
	if (own !== undefined) return own;
	const reference = findChild(shape, "p:style/a:fillRef");
	if (reference !== undefined) return referencedFill(reference, sheet.context);
	return inherited.map(given).find((fill) => fill !== undefined) ?? NO_FILL;
}

/** The outline of an object: its own over that of its style, or that of a placeholder it follows. */
function lineOf(followed: readonly XmlElement[], sheet: Sheet): DrawnLine {
	const [own, ...inherited] = followed.map((shape) => findChild(propertiesOf(shape), "a:ln"));
	const reference = findChild(followed[0], "p:style/a:lnRef");
	const usual = reference === undefined ? inherited.find((line) => line !== undefined) : undefined;
	return readLine(own ?? usual, reference, sheet.context);
}

/** An object as it is drawn once its element is `source`, which has another shape, outline or effects of its own, or changes its image in another way. */
export function withLookOf(
	object: DrawnObject,
	source: XmlElement,
	context: DrawingContext,
): DrawnObject {
	const line = findChild(propertiesOf(source), "a:ln");
	return {
		...object,
		source,
		geometry: readGeometry([source]),
		line: readLine(line, findChild(source, "p:style/a:lnRef"), context),
		effects: effectsOfObject([source], context),
		bevel: bevelOf(source, effectStyleOf(source, context)),
		imageAdjustments: readImageAdjustments(findChild(source, "p:blipFill"), context),
	};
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

function tableOf(shape: XmlElement, sheet: Sheet): DrawnTable | null {
	return readTable(shape, {
		context: sheet.context,
		tableStyles: sheet.tableStyles,
		styles: stylesFor([shape], null, sheet),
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
	const picture = findChild(shape, "p:blipFill");
	const inside = kind === "group" ? childMapping(transform, frame, turn) : mapping;
	const members = kind === "group" ? membersOf(shape) : [];
	const table = kind === "table" ? tableOf(shape, sheet) : null;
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
		effects:
			table === null
				? effectsOfObject(followed, sheet.context)
				: readEffects(table.effects, sheet.context),
		bevel: bevelOf(shape, effectStyleOf(shape, sheet.context)),
		text: textOf(followed, placeholder, sheet),
		children: members.map((member) => readObject(member, sheet, inside)),
		table,
		geometry: readGeometry(followed),
		image: imageOf(picture, sheet.context),
		crop: readCrop(picture),
		imageAdjustments: readImageAdjustments(picture, sheet.context),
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
