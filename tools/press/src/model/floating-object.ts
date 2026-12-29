import { withDecorative } from "./alternative-text.ts";
import { element, type XmlElement } from "./xml.ts";

const COMPATIBILITY = "http://schemas.openxmlformats.org/markup-compatibility/2006";
const PLACED = "http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing";
const DRAWING = "http://schemas.openxmlformats.org/drawingml/2006/main";

/** What tells programs the kind of what an a:graphic holds, by the element that draws it, and the prefix that they must know to read it, if any. */
const CONTENTS: Readonly<Record<string, { readonly uri: string; readonly needs?: string }>> = {
	"wps:wsp": {
		uri: "http://schemas.microsoft.com/office/word/2010/wordprocessingShape",
		needs: "wps",
	},
	"wpg:wgp": {
		uri: "http://schemas.microsoft.com/office/word/2010/wordprocessingGroup",
		needs: "wpg",
	},
	"w14:contentPart": {
		uri: "http://schemas.microsoft.com/office/word/2010/wordprocessingInk",
		needs: "wpi",
	},
	"pic:pic": { uri: "http://schemas.openxmlformats.org/drawingml/2006/picture" },
};

const UNITS_IN_POINT = 12_700;

/** The edges and the middle of what an object is measured from, as files name them. */
export type AxisAlign = "left" | "right" | "top" | "bottom" | "center";

/** Where one axis of an object is, from what its relativeFrom names, such as page or column: lined up with that, or an offset in points away. */
export interface AxisPlace {
	readonly from: string;
	readonly offset: number | AxisAlign;
}

/** What a file tells an object by. */
export interface ObjectIdentity {
	readonly name: string;
	/** The number that files know the drawing by, which no other in the document has. */
	readonly id: number;
	/** Its place among the floating objects, the larger ones in front. */
	readonly order: number;
}

interface FloatingObject {
	readonly identity: ObjectIdentity;
	readonly across: AxisPlace;
	readonly down: AxisPlace;
	/** Its size in points. */
	readonly width: number;
	readonly height: number;
	/** How far text that wraps around it stays from its sides, in points. */
	readonly gap: number;
	/** What has the text wrap around it, and how far that stays from its top and bottom, or left out for one in front of the text. */
	readonly wrap?: { readonly element: XmlElement; readonly gap: number };
	/** Whether it only decorates the page, behind the text. */
	readonly isBackdrop?: boolean;
	/** The wps:wsp that draws it. */
	readonly shape: XmlElement;
}

/** A length in points in the units of drawings. */
export function drawingUnits(points: number): number {
	return Math.round(points * UNITS_IN_POINT);
}

/** The wp:positionH or wp:positionV that puts one axis of an object at its place. */
export function axisPosition(axis: "H" | "V", { from, offset }: AxisPlace): XmlElement {
	const place =
		typeof offset === "string"
			? element("wp:align", {}, [offset])
			: element("wp:posOffset", {}, [String(drawingUnits(offset))]);
	return element(`wp:position${axis}`, { relativeFrom: from }, [place]);
}

/** The a:graphic that holds the element that draws an object. */
export function graphicHolding(content: XmlElement): XmlElement {
	return element("a:graphic", { "xmlns:a": DRAWING }, [
		element("a:graphicData", { uri: CONTENTS[content.name]?.uri }, [content]),
	]);
}

/** A run that holds the wp:anchor or wp:inline of an object, in an alternative where not every program can read the element named `content` that draws it. */
export function drawingRun(frame: XmlElement, content: string): XmlElement {
	const drawing = element("w:drawing", {}, [frame]);
	const { uri, needs } = CONTENTS[content] ?? {};
	if (needs === undefined) return element("w:r", {}, [drawing]);
	return element("w:r", {}, [
		element("mc:AlternateContent", { "xmlns:mc": COMPATIBILITY }, [
			element("mc:Choice", { Requires: needs, [`xmlns:${needs}`]: uri }, [drawing]),
		]),
	]);
}

/** A run that anchors an object in front of the text, behind it as a backdrop, or among it where that wraps around it. */
export function floatingObject(object: FloatingObject): XmlElement {
	const { identity, isBackdrop = false } = object;
	const { name, id, order } = identity;
	const gap = drawingUnits(object.gap);
	const gapDown = drawingUnits(object.wrap?.gap ?? 0);
	const settings = {
		...{
			distT: gapDown,
			distB: gapDown,
			distL: gap,
			distR: gap,
			simplePos: 0,
			relativeHeight: order,
		},
		...{ behindDoc: isBackdrop ? 1 : 0, locked: 0, layoutInCell: 1, allowOverlap: 1 },
	};
	const names = element("wp:docPr", { id, name });
	const anchor = element("wp:anchor", { "xmlns:wp": PLACED, ...settings }, [
		element("wp:simplePos", { x: 0, y: 0 }),
		axisPosition("H", object.across),
		axisPosition("V", object.down),
		element("wp:extent", { cx: drawingUnits(object.width), cy: drawingUnits(object.height) }),
		element("wp:effectExtent", { l: 0, t: 0, r: 0, b: 0 }),
		object.wrap?.element ?? element("wp:wrapNone"),
		isBackdrop ? withDecorative(names, true) : names,
		element("wp:cNvGraphicFramePr"),
		graphicHolding(object.shape),
	]);
	return drawingRun(anchor, object.shape.name);
}
