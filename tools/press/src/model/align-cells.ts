import { type Alignment, alignmentProperty } from "./alignment-property.ts";
import { cellsChanged, chosenCells } from "./change-cells.ts";
import { changeProperties, changeWithin } from "./change-paragraphs.ts";
import type { TableTarget } from "./edit-table.ts";
import type { Change } from "./edit-text.ts";
import type { Looks } from "./looks.ts";
import { readParagraphLook } from "./paragraph-look.ts";
import { propertiesOf, withoutProperties, withProperty } from "./properties.ts";
import type { ParagraphBlock } from "./stories.ts";
import { element, findChild, type XmlElement } from "./xml.ts";

/** Where text stands in its cell: what w:vAlign calls that, and how its paragraphs are aligned. */
interface CellPlacing {
	readonly anchor: "top" | "center" | "bottom";
	readonly align: Alignment;
}

/** The nine places of text in a cell, in the order of the Cell Alignment menu. */
const PLACINGS = {
	"top-left": { anchor: "top", align: "left" },
	"top-centre": { anchor: "top", align: "centre" },
	"top-right": { anchor: "top", align: "right" },
	"centre-left": { anchor: "center", align: "left" },
	centre: { anchor: "center", align: "centre" },
	"centre-right": { anchor: "center", align: "right" },
	"bottom-left": { anchor: "bottom", align: "left" },
	"bottom-centre": { anchor: "bottom", align: "centre" },
	"bottom-right": { anchor: "bottom", align: "right" },
} as const satisfies Readonly<Record<string, CellPlacing>>;

export type CellAlignment = keyof typeof PLACINGS;

export const CELL_ALIGNMENTS = Object.keys(PLACINGS) as CellAlignment[];

/** The settings of a paragraph, a w:pPr, with an alignment, written only where its style has another one. */
function withAlignment(
	looks: Looks,
	paragraph: ParagraphBlock,
	align: Alignment,
): (own: XmlElement) => XmlElement {
	return (own) => {
		const plain = withoutProperties(own, "w:jc");
		const usual = readParagraphLook(looks.propertiesIn(paragraph, propertiesOf(plain)));
		return usual.align === align
			? plain
			: withProperty(plain, alignmentProperty(align, usual.direction));
	};
}

/** The settings of a cell, a w:tcPr, with its text at a height. */
export function withAnchor(own: XmlElement, anchor: CellPlacing["anchor"]): XmlElement {
	if (anchor === "top") return withoutProperties(own, "w:vAlign");
	return withProperty(own, element("w:vAlign", { "w:val": anchor }));
}

/** Puts the text of the chosen cells at one of the nine places. */
export function cellsAligned(target: TableTarget, alignment: CellAlignment): Change {
	const { looks } = target.document;
	const { anchor, align } = PLACINGS[alignment];
	return cellsChanged(target, ({ story }) => (cell) => {
		const paragraphs = story.paragraphs.map((paragraph) => {
			const change = withAlignment(looks, paragraph, align);
			return [paragraph.element, (own: XmlElement) => changeProperties(own, change)] as const;
		});
		const aligned = changeWithin(cell, new Map(paragraphs));
		return changeProperties(aligned, (own) => withAnchor(own, anchor), "w:tcPr");
	});
}

/** The place that the text of every chosen cell has, or undefined where they differ or have none of the nine. */
export function shownAlignment(target: TableTarget): CellAlignment | undefined {
	const { looks } = target.document;
	const cells = chosenCells(target);
	const anchors = cells.map(
		({ element: cell }) => findChild(cell, "w:tcPr/w:vAlign")?.attributes["w:val"] ?? "top",
	);
	const aligns = cells
		.flatMap(({ story }) => story.paragraphs)
		.map((paragraph) => looks.paragraph(paragraph).look.align);
	return CELL_ALIGNMENTS.find((each) => {
		const { anchor, align } = PLACINGS[each];
		return anchors.every((own) => own === anchor) && aligns.every((own) => own === align);
	});
}
