import { element, type XmlElement } from "./xml.ts";

const COMPATIBILITY = "http://schemas.openxmlformats.org/markup-compatibility/2006";
const SHAPE = "http://schemas.microsoft.com/office/word/2010/wordprocessingShape";
const PLACED = "http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing";
const DRAWING = "http://schemas.openxmlformats.org/drawingml/2006/main";

const UNITS_IN_POINT = 12_700;

/** Where one axis of a box is centred: in its relativeFrom, such as page or rightMargin. */
interface BoxPlace {
	readonly across: string;
	readonly down: string;
}

interface FloatingBox extends BoxPlace {
	readonly name: string;
	/** The number that files know the drawing by, which no other in the document has. */
	readonly id: number;
	/** Its place among the floating objects, the larger ones in front. */
	readonly order: number;
	/** The length of each side in points. */
	readonly side: number;
	readonly paragraphs: readonly XmlElement[];
}

function centredIn(axis: "H" | "V", from: string): XmlElement {
	return element(`wp:position${axis}`, { relativeFrom: from }, [
		element("wp:align", {}, ["center"]),
	]);
}

/** The shape of a box without fill and outline, its text in the middle with no space around it. */
function boxShape(side: number, paragraphs: readonly XmlElement[]): XmlElement {
	const frame = element("a:xfrm", {}, [
		element("a:off", { x: 0, y: 0 }),
		element("a:ext", { cx: side, cy: side }),
	]);
	const body = {
		...{ rot: 0, vert: "horz", wrap: "square" },
		...{ lIns: 0, tIns: 0, rIns: 0, bIns: 0, anchor: "ctr", anchorCtr: 0 },
	};
	return element("wps:wsp", {}, [
		element("wps:cNvSpPr", { txBox: 1 }),
		element("wps:spPr", {}, [
			frame,
			element("a:prstGeom", { prst: "rect" }, [element("a:avLst")]),
			element("a:noFill"),
			element("a:ln", {}, [element("a:noFill")]),
		]),
		element("wps:txbx", {}, [element("w:txbxContent", {}, paragraphs)]),
		element("wps:bodyPr", body, [element("a:noAutofit")]),
	]);
}

/** A run that anchors a square text box in front of the text, centred across and down in what it is placed in. */
export function floatingTextBox(box: FloatingBox): XmlElement {
	const side = box.side * UNITS_IN_POINT;
	const settings = {
		...{ distT: 0, distB: 0, distL: 0, distR: 0, simplePos: 0, relativeHeight: box.order },
		...{ behindDoc: 0, locked: 0, layoutInCell: 1, allowOverlap: 1 },
	};
	const anchor = element("wp:anchor", { "xmlns:wp": PLACED, ...settings }, [
		element("wp:simplePos", { x: 0, y: 0 }),
		centredIn("H", box.across),
		centredIn("V", box.down),
		element("wp:extent", { cx: side, cy: side }),
		element("wp:effectExtent", { l: 0, t: 0, r: 0, b: 0 }),
		element("wp:wrapNone"),
		element("wp:docPr", { id: box.id, name: box.name }),
		element("wp:cNvGraphicFramePr"),
		element("a:graphic", { "xmlns:a": DRAWING }, [
			element("a:graphicData", { uri: SHAPE }, [boxShape(side, box.paragraphs)]),
		]),
	]);
	return element("w:r", {}, [
		element("mc:AlternateContent", { "xmlns:mc": COMPATIBILITY }, [
			element("mc:Choice", { Requires: "wps", "xmlns:wps": SHAPE }, [
				element("w:drawing", {}, [anchor]),
			]),
		]),
	]);
}
