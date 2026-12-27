import { childElements, findChild, numberAttribute, type XmlElement } from "./xml.ts";

/** What a shape's p:ph says of the placeholder it is. */
export interface Placeholder {
	/** Its type as p:ph names it, obj for a content placeholder. */
	readonly type: string;
	readonly index: number;
	readonly vertical: boolean;
}

/** The index that Office Open XML gives a slide's placeholder that its layout has no place for. */
export const UNPLACED_INDEX = 4_294_967_295;

/** The placeholders of the date, footer and slide number, which a new slide leaves on its layout. */
const FOOTERS: ReadonlySet<string> = new Set(["dt", "ftr", "sldNum"]);
const TITLES: ReadonlySet<string> = new Set(["title", "ctrTitle"]);

/** The master's placeholder that gives a layout's its frame and style, where its type differs. */
const MASTER_TYPES: Readonly<Record<string, string>> = {
	ctrTitle: "title",
	title: "title",
	dt: "dt",
	ftr: "ftr",
	sldNum: "sldNum",
	hdr: "hdr",
	sldImg: "sldImg",
};

const OBJECT_NAMES: Readonly<Record<string, string>> = {
	title: "Title",
	ctrTitle: "Title",
	subTitle: "Subtitle",
	obj: "Content Placeholder",
	pic: "Picture Placeholder",
	chart: "Chart Placeholder",
	tbl: "Table Placeholder",
	media: "Media Placeholder",
	dt: "Date Placeholder",
	ftr: "Footer Placeholder",
	sldNum: "Slide Number Placeholder",
	hdr: "Header Placeholder",
	sldImg: "Slide Image Placeholder",
};

export function isTitle(placeholder: Pick<Placeholder, "type">): boolean {
	return TITLES.has(placeholder.type);
}

export function isFooter(placeholder: Pick<Placeholder, "type">): boolean {
	return FOOTERS.has(placeholder.type);
}

/** The properties that say what a shape is: its p:nvSpPr, p:nvPicPr and so on. */
export function identityOf(shape: XmlElement): XmlElement | undefined {
	return childElements(shape).find((each) => each.name.startsWith("p:nv"));
}

/** The p:ph that makes a shape a placeholder, or undefined for a shape that is none. */
export function placeholderMark(shape: XmlElement): XmlElement | undefined {
	return findChild(identityOf(shape), "p:nvPr/p:ph");
}

/** The placeholder a shape is, or null for one that is none. */
export function placeholderOf(shape: XmlElement): Placeholder | null {
	const mark = placeholderMark(shape);
	if (mark === undefined) return null;
	return {
		type: mark.attributes.type ?? "obj",
		index: numberAttribute(mark, "idx", 0),
		vertical: mark.attributes.orient === "vert",
	};
}

/** The shapes inside a group or a part's shape tree, back to front. */
export function membersOf(group: XmlElement | undefined): XmlElement[] {
	return childElements(group).filter(
		(each) => !["p:nvGrpSpPr", "p:grpSpPr", "p:extLst"].includes(each.name),
	);
}

/** The shapes of a slide, layout or master part, back to front. */
export function shapesOf(root: XmlElement | undefined): XmlElement[] {
	return membersOf(findChild(root, "p:cSld/p:spTree"));
}

function findPlaceholder(
	root: XmlElement | undefined,
	matches: (placeholder: Placeholder) => boolean,
): XmlElement | undefined {
	return shapesOf(root).find((shape) => {
		const placeholder = placeholderOf(shape);
		return placeholder !== null && matches(placeholder);
	});
}

/** The layout's shape that a slide's placeholder follows: the one with its index, or for a title the layout's title. One that has no place on its layout follows none. */
export function layoutPlaceholder(
	layout: XmlElement | undefined,
	placeholder: Placeholder,
): XmlElement | undefined {
	if (placeholder.index === UNPLACED_INDEX) return undefined;
	if (isTitle(placeholder)) return findPlaceholder(layout, isTitle);
	return (
		findPlaceholder(layout, (each) => each.index === placeholder.index && !isTitle(each)) ??
		findPlaceholder(layout, (each) => each.type === placeholder.type)
	);
}

/** The master's shape that a layout's placeholder follows: the one of its kind. */
export function masterPlaceholder(
	master: XmlElement | undefined,
	placeholder: Placeholder,
): XmlElement | undefined {
	const type = MASTER_TYPES[placeholder.type] ?? "body";
	return findPlaceholder(master, (each) => each.type === type);
}

/** What a slide names a placeholder before its number, such as Content Placeholder. */
export function placeholderName(placeholder: Placeholder): string {
	if (placeholder.vertical) {
		return isTitle(placeholder) ? "Vertical Title" : "Vertical Text Placeholder";
	}
	return OBJECT_NAMES[placeholder.type] ?? "Text Placeholder";
}
