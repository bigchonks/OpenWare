import type { PressPlace } from "@openware/tool-sdk/headless";
import { t } from "../text.ts";
import { changeParagraphs } from "./change-paragraphs.ts";
import { textRuns } from "./edit-inline.ts";
import type { Change } from "./edit-text.ts";
import { drawingUnits, floatingObject } from "./floating-object.ts";
import { insertedAt } from "./insert-runs.ts";
import type { LaidPage } from "./layout.ts";
import { newObject } from "./new-object.ts";
import type { OpenDocument } from "./open-document.ts";
import { paragraphAt } from "./places.ts";
import { shapeProperties } from "./shape-properties.ts";
import { newTextBody } from "./text-body.ts";
import type { ShapeColour, TextBoxDesign } from "./text-box-designs.ts";
import { textBoxElement } from "./text-box-element.ts";
import { colourElement } from "./text-colour.ts";
import type { Theme } from "./theme.ts";
import { element, type XmlElement } from "./xml.ts";

/** How far below the top of its paragraph a text box stands, in points. */
const BELOW = 14.4;

/** How far text that goes round it stays from its left and right, and from its top and bottom, in points. */
const GAPS = { across: 9, down: 3.6 };

/** How high it is until it is as high as its text, in points. */
const FIRST_HEIGHT = 36;

/** The line at the left of a paragraph: 3 pt wide, in eighths of a point, and 8 pt from the text. */
const BAR = { "w:val": "single", "w:sz": 24, "w:space": 8 };

/** How many units of drawings a per cent of a colour's lightness has. */
const UNITS_IN_PERCENT = 1000;

/** What has text go round a box, or stay above and below it. */
const WRAPS: Readonly<Record<TextBoxDesign["wrapping"], XmlElement>> = {
	square: element("wp:wrapSquare", { wrapText: "bothSides" }),
	"top-and-bottom": element("wp:wrapTopAndBottom"),
};

function solidFill({ scheme, keeps, adds }: ShapeColour): XmlElement {
	const changes = [
		...(keeps === undefined ? [] : [element("a:lumMod", { val: keeps * UNITS_IN_PERCENT })]),
		...(adds === undefined ? [] : [element("a:lumOff", { val: adds * UNITS_IN_PERCENT })]),
	];
	return element("a:solidFill", {}, [element("a:schemeClr", { val: scheme }, changes)]);
}

/** The fill and the outline of a design's wps:spPr. */
function shapeLook({ fill, line }: TextBoxDesign): XmlElement[] {
	const none = element("a:noFill");
	const width = line === null ? undefined : drawingUnits(line.width);
	return [
		fill === null ? none : solidFill(fill),
		element("a:ln", { w: width }, [line === null ? none : solidFill(line.colour)]),
	];
}

/** The w:rPr of a design's text, or undefined for text as its style has it. */
function textProperties({ text }: TextBoxDesign, theme: Theme): XmlElement | undefined {
	const { size, colour, bold, italic } = text;
	const coloured = colour === undefined ? undefined : colourElement(colour, theme);
	const properties = [
		...(bold ? [element("w:b"), element("w:bCs")] : []),
		...(italic ? [element("w:i"), element("w:iCs")] : []),
		...(coloured === undefined ? [] : [coloured]),
		...(size === undefined
			? []
			: [element("w:sz", { "w:val": size * 2 }), element("w:szCs", { "w:val": size * 2 })]),
	];
	return properties.length === 0 ? undefined : element("w:rPr", {}, properties);
}

/** The paragraph of a design with its sample text. */
function sampleParagraph(design: TextBoxDesign, sample: string, theme: Theme): XmlElement {
	const { hasBar, isCentred } = design.text;
	const look = textProperties(design, theme);
	const accent = colourElement("Accent 1", theme)?.attributes;
	const bar = { ...BAR, "w:color": accent?.["w:val"], "w:themeColor": accent?.["w:themeColor"] };
	const properties = [
		...(hasBar ? [element("w:pBdr", {}, [element("w:left", bar)])] : []),
		...(isCentred ? [element("w:jc", { "w:val": "center" })] : []),
		...(look === undefined ? [] : [look]),
	];
	const own = properties.length === 0 ? [] : [element("w:pPr", {}, properties)];
	return element("w:p", {}, [...own, ...textRuns(sample, look)]);
}

/** How large a design is on a page, in points. */
function sizeOn({ width, height, margins }: LaidPage, { share, isPanel }: TextBoxDesign) {
	if (isPanel) return { width: width * share, height };
	return {
		width: Math.max(1, width - margins.left - margins.right) * share,
		height: FIRST_HEIGHT,
	};
}

/** Anchors a ready-made text box in the paragraph of a place, `page` being the one that shows it, and selects its sample text. */
export function insertTextBox(
	document: OpenDocument,
	design: TextBoxDesign,
	{ place, page }: { readonly place: PressPlace; readonly page: LaidPage },
): Change & { readonly name: string } {
	const { at, isPanel = false, margin, preset, wrapping } = design;
	const identity = newObject(document, t("shape.text-box"));
	const { name } = identity;
	const size = sizeOn(page, design);
	const sample = t("text-boxes.sample");
	const insets =
		margin === undefined ? {} : { left: margin, right: margin, top: margin, bottom: margin };
	const run = floatingObject({
		identity,
		across: { from: isPanel ? "page" : "margin", offset: at },
		down: isPanel ? { from: "page", offset: "top" } : { from: "paragraph", offset: BELOW },
		...size,
		gap: GAPS.across,
		wrap: { gap: GAPS.down, element: WRAPS[wrapping] },
		shape: textBoxElement({
			geometry: shapeProperties({ preset, ...size }, shapeLook(design)),
			paragraphs: [sampleParagraph(design, sample, document.looks.theme)],
			body: newTextBody({ insets, fits: !isPanel }),
		}),
	});
	const block = paragraphAt(document, place);
	return {
		name,
		pack: changeParagraphs(document, new Map([[block, insertedAt(0, [run])]])),
		selection: {
			kind: "text",
			in: { object: name },
			anchor: { paragraph: 1, offset: 0 },
			head: { paragraph: 1, offset: sample.length },
		},
	};
}
