import { element, type XmlElement } from "./xml.ts";

/** The namespaces of a PresentationML part's root element. */
export const SHEET_NAMESPACES = {
	"xmlns:a": "http://schemas.openxmlformats.org/drawingml/2006/main",
	"xmlns:r": "http://schemas.openxmlformats.org/officeDocument/2006/relationships",
	"xmlns:p": "http://schemas.openxmlformats.org/presentationml/2006/main",
} as const;

/** What a shape tree or group starts with: its identity, and a transform that leaves what it holds where it is. */
export function groupHead(identity: { readonly id: number; readonly name: string }): XmlElement[] {
	const origin = { x: 0, y: 0 };
	const extent = { cx: 0, cy: 0 };
	return [
		element("p:nvGrpSpPr", {}, [
			element("p:cNvPr", { ...identity }),
			element("p:cNvGrpSpPr"),
			element("p:nvPr"),
		]),
		element("p:grpSpPr", {}, [
			element("a:xfrm", {}, [
				element("a:off", origin),
				element("a:ext", extent),
				element("a:chOff", origin),
				element("a:chExt", extent),
			]),
		]),
	];
}

/** A shape tree holding `shapes`, back to front. */
export function shapeTree(shapes: readonly XmlElement[]): XmlElement {
	return element("p:spTree", {}, [...groupHead({ id: 1, name: "" }), ...shapes]);
}

interface PlaceholderShape {
	/** Its id on the slide, from 2. */
	readonly id: number;
	/** The number its name ends in; left out, the one before its id. */
	readonly number?: number;
	/** Its name without the number, such as Title. */
	readonly name: string;
	/** Its p:ph. */
	readonly mark: XmlElement;
	/** What its p:spPr holds, such as its frame; nothing to follow its layout. */
	readonly properties?: readonly XmlElement[];
	/** What its p:txBody holds; left out for a placeholder that holds no text. */
	readonly text?: readonly XmlElement[];
}

/** A placeholder's p:sp. */
export function placeholderShape(shape: PlaceholderShape): XmlElement {
	const { id, number = id - 1, name, mark, properties = [], text } = shape;
	return element("p:sp", {}, [
		element("p:nvSpPr", {}, [
			element("p:cNvPr", { id, name: `${name} ${number}` }),
			element("p:cNvSpPr", {}, [element("a:spLocks", { noGrp: 1 })]),
			element("p:nvPr", {}, [mark]),
		]),
		element("p:spPr", {}, properties),
		...(text === undefined ? [] : [element("p:txBody", {}, text)]),
	]);
}

/** The p:clrMapOvr of a layout or slide that keeps its master's colours. */
export function masterColours(): XmlElement {
	return element("p:clrMapOvr", {}, [element("a:masterClrMapping")]);
}
