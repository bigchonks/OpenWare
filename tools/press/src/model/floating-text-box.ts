import { floatingObject, type ObjectIdentity } from "./floating-object.ts";
import { shapeProperties } from "./shape-properties.ts";
import { newTextBody } from "./text-body.ts";
import { textBoxElement } from "./text-box-element.ts";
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
	const insets = { left: 0, top: 0, right: 0, bottom: 0 };
	return textBoxElement({
		geometry: shapeProperties({ preset: "rect", width: side, height: side }, [
			element("a:noFill"),
			element("a:ln", {}, [element("a:noFill")]),
		]),
		paragraphs,
		body: newTextBody({ insets, anchor: "middle" }),
	});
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
