import type { PressRange } from "@openware/tool-sdk/headless";
import { withHeaderAt } from "./blank-headers.ts";
import { buildingBlock } from "./building-block.ts";
import { changeParagraphs } from "./change-paragraphs.ts";
import type { Change } from "./edit-text.ts";
import { ensureBuiltInStyle } from "./ensure-built-in-style.ts";
import { floatingTextBox } from "./floating-text-box.ts";
import { designContent, designProperties, pieceRuns } from "./header-designs.ts";
import { type HeaderPlace, headerIn, headerStyle } from "./header-place.ts";
import { insertedAt, replaceWithRuns } from "./insert-runs.ts";
import { newObject } from "./new-object.ts";
import { type OpenDocument, openDocument } from "./open-document.ts";
import { type OfficePackage, readPart, withPart } from "./package.ts";
import { NUMBER_PLACES, type PageNumberDesign } from "./page-number-designs.ts";
import { paragraphIn, storyAt } from "./places.ts";
import { withProperty } from "./properties.ts";
import { withoutPlacedNumbers } from "./remove-page-numbers.ts";
import { isBareParagraph, watermarkRuns } from "./watermarks.ts";
import { childElements, element, withChildren, type XmlElement } from "./xml.ts";

/** The length of each side of the box beside the text, in points. */
const BOX_SIDE = 40;

/** What w:jc calls each alignment of a design. */
const ALIGNMENTS = { left: "left", center: "center", right: "right" } as const;

/** The runs of a design, in the look it has of its own. */
function numberRuns(
	design: PageNumberDesign,
	pack: OfficePackage,
	pages: number,
): readonly XmlElement[] {
	const [part] = design.parts;
	return designContent({ ...design, parts: [{ ...part, at: "left" }] }, pack, pages);
}

/** A document with a header or footer that holds no page number design but those in its lines. */
function clearedOfNumbers(before: OpenDocument, place: HeaderPlace): OpenDocument {
	const document = withHeaderAt(before, headerIn(place));
	const { part } = storyAt(document, headerIn(place));
	return openDocument(withoutPlacedNumbers(document.pack, part));
}

/** Puts a design above the text of a header or footer, or in place of its one empty paragraph. */
export function insertEdgeNumber(
	before: OpenDocument,
	place: HeaderPlace,
	design: PageNumberDesign,
	pages: number,
): OfficePackage {
	const document = clearedOfNumbers(before, place);
	const { part } = storyAt(document, headerIn(place));
	const { pack, id } = ensureBuiltInStyle(document, headerStyle(place.side));
	const root = readPart(pack, part);
	const blocks = childElements(root);
	const isEmpty = blocks.length === 1 && blocks.every(isBareParagraph);
	const alignment = element("w:jc", { "w:val": ALIGNMENTS[design.parts[0].at] });
	const paragraph = element("w:p", {}, [
		withProperty(designProperties(design, place.side, id), alignment),
		...(isEmpty ? blocks.flatMap(watermarkRuns) : []),
		...numberRuns(design, pack, pages),
	]);
	const { gallery } = NUMBER_PLACES[place.side === "header" ? "top" : "bottom"];
	const control = buildingBlock(gallery, [paragraph]);
	return withPart(pack, part, withChildren(root, [control, ...(isEmpty ? [] : blocks)]));
}

/** Puts a design in a text box half-way down the margin of every page with a header. */
export function insertSideNumber(
	before: OpenDocument,
	place: HeaderPlace,
	design: PageNumberDesign,
	pages: number,
): OfficePackage {
	const document = clearedOfNumbers(before, place);
	const [part] = design.parts;
	const paragraph = element("w:p", {}, [
		element("w:pPr", {}, [
			element("w:spacing", { "w:before": 0, "w:after": 0, "w:line": 240, "w:lineRule": "auto" }),
			element("w:jc", { "w:val": "center" }),
		]),
		...numberRuns(design, document.pack, pages),
	]);
	const box = floatingTextBox({
		...newObject(document, "Text Box"),
		across: part.at === "left" ? "leftMargin" : "rightMargin",
		down: "page",
		side: BOX_SIDE,
		paragraphs: [paragraph],
	});
	const first = paragraphIn(storyAt(document, headerIn(place)), 1);
	const control = buildingBlock(NUMBER_PLACES.margins.gallery, [box]);
	return changeParagraphs(document, new Map([[first, insertedAt(0, [control])]]));
}

/** Puts a design in place of a range, in the formatting `format` or else that beside it. */
export function insertTextNumber(
	document: OpenDocument,
	range: PressRange,
	{ design: { parts }, pages }: { design: PageNumberDesign; pages: number },
	format: XmlElement | null,
): Change {
	const [{ pieces }] = parts;
	return replaceWithRuns(document, range, format, (look) => {
		const runs = pieces.flatMap((piece) => pieceRuns(piece, pages, look));
		// A number alone is a field like any other, which nothing needs to hold together.
		return pieces.length === 1 ? runs : [buildingBlock(NUMBER_PLACES.current.gallery, runs)];
	});
}
