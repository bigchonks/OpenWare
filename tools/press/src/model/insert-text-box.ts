import type { PressPlace } from "@openware/tool-sdk/headless";
import { t } from "../text.ts";
import { changeParagraphs } from "./change-paragraphs.ts";
import { textRuns } from "./edit-inline.ts";
import type { Change } from "./edit-text.ts";
import { floatingObject } from "./floating-object.ts";
import { insertedAt } from "./insert-runs.ts";
import type { LaidPage } from "./layout.ts";
import { newObject } from "./new-object.ts";
import type { OpenDocument } from "./open-document.ts";
import { paragraphAt } from "./places.ts";
import { runLook } from "./run-look.ts";
import { shapePaint } from "./shape-paint.ts";
import { shapeProperties } from "./shape-properties.ts";
import { newTextBody } from "./text-body.ts";
import type { TextBoxDesign } from "./text-box-designs.ts";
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

/** What has text go round a box, or stay above and below it. */
const WRAPS: Readonly<Record<TextBoxDesign["wrapping"], XmlElement>> = {
	square: element("wp:wrapSquare", { wrapText: "bothSides" }),
	"top-and-bottom": element("wp:wrapTopAndBottom"),
};

/** The paragraph of a design with its sample text. */
function sampleParagraph(design: TextBoxDesign, sample: string, theme: Theme): XmlElement {
	const { hasBar, isCentred } = design.text;
	const look = runLook(design.text, theme);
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
			geometry: shapeProperties({ preset, ...size }, shapePaint(design)),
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
