import { floatingObject, type ObjectIdentity } from "./floating-object.ts";
import { shapeProperties } from "./shape-properties.ts";
import { element, type XmlElement } from "./xml.ts";

interface FloatingBox extends ObjectIdentity {
	/** What it is centred in across and down, as relativeFrom names it, such as page or rightMargin. */
	readonly across: string;
	readonly down: string;
	/** The length of each side in points. */
	readonly side: number;
	readonly paragraphs: readonly XmlElement[];
}

/** The shape of a box without fill and outline, its text in the middle with no space around it. */
function boxShape(side: number, paragraphs: readonly XmlElement[]): XmlElement {
	const body = {
		...{ rot: 0, vert: "horz", wrap: "square" },
		...{ lIns: 0, tIns: 0, rIns: 0, bIns: 0, anchor: "ctr", anchorCtr: 0 },
	};
	return element("wps:wsp", {}, [
		element("wps:cNvSpPr", { txBox: 1 }),
		shapeProperties({ preset: "rect", width: side, height: side }, [
			element("a:noFill"),
			element("a:ln", {}, [element("a:noFill")]),
		]),
		element("wps:txbx", {}, [element("w:txbxContent", {}, paragraphs)]),
		element("wps:bodyPr", body, [element("a:noAutofit")]),
	]);
}

/** A run that anchors a square text box in front of the text, centred across and down in what it is placed in. */
export function floatingTextBox({ across, down, side, paragraphs, ...identity }: FloatingBox) {
	return floatingObject({
		identity,
		across: { from: across, offset: "center" },
		down: { from: down, offset: "center" },
		...{ width: side, height: side, gap: 0 },
		shape: boxShape(side, paragraphs),
	});
}
