import { galleryOf } from "./building-block.ts";
import { changeParagraphs } from "./change-paragraphs.ts";
import { replaceStretch } from "./edit-inline.ts";
import { contentOf, type Piece, readElements, readInline } from "./inline.ts";
import { isBlank, type OpenDocument, type OpenSection } from "./open-document.ts";
import { type OfficePackage, readPart, relationshipsOf } from "./package.ts";
import { NUMBER_PLACES } from "./page-number-designs.ts";
import { watermarkRuns } from "./watermarks.ts";
import { childElements, element, findChild, withChildren, type XmlElement } from "./xml.ts";

const GALLERIES = new Set(Object.values(NUMBER_PLACES).map(({ gallery }) => gallery));

type Removal = readonly [XmlElement, (inside: XmlElement) => XmlElement | readonly XmlElement[]];

/** Tells whether an element is a page number design that goes. */
type Choice = (holder: XmlElement) => boolean;

function isNumber(holder: XmlElement): boolean {
	return GALLERIES.has(galleryOf(holder) ?? "");
}

/** Whether an element is a page number design that stands by itself, not in a line of text. */
function isPlacedNumber(holder: XmlElement): boolean {
	return isNumber(holder) && galleryOf(holder) !== NUMBER_PLACES.current.gallery;
}

/** What stays where a design stood: its watermark, and an empty paragraph where the text would hold none without. */
function leftOf(control: XmlElement, parent: XmlElement): XmlElement[] {
	const paragraph = findChild(control, "w:sdtContent/w:p");
	if (paragraph === undefined) return [];
	const watermarks = watermarkRuns(control);
	const hasOthers = childElements(parent).some(({ name }) => name === "w:p");
	if (hasOthers && watermarks.length === 0) return [];
	const style = findChild(paragraph, "w:pPr/w:pStyle");
	const own = style === undefined ? [] : [element("w:pPr", {}, [style])];
	return [element("w:p", {}, [...own, ...watermarks])];
}

/** What takes the designs of a choice out of an element. */
function designRemovals(parent: XmlElement, isChosen: Choice): Removal[] {
	return childElements(parent).flatMap((child): Removal[] =>
		isChosen(child) ? [[child, () => leftOf(child, parent)]] : designRemovals(child, isChosen),
	);
}

/** The stretches of a paragraph that are the results of PAGE fields, the last first. */
function pageStretches(pieces: readonly Piece[]) {
	const fields = Map.groupBy(pieces, ({ field }) => field);
	return [...fields]
		.filter(([field]) => /^\s*PAGE\b/i.test(field?.code ?? ""))
		.map(([field, results]) => {
			const last = results.at(-1);
			const from = field?.start ?? 0;
			return { from, to: last === undefined ? from : last.start + last.text.length };
		})
		.reverse();
}

function withoutPageFields(paragraph: XmlElement): XmlElement {
	const properties = childElements(paragraph).filter(({ name }) => name === "w:pPr");
	const content = pageStretches(readInline(paragraph).pieces).reduce(
		(left, stretch) => replaceStretch(readElements(left).spans, stretch, []),
		contentOf(paragraph),
	);
	return withChildren(paragraph, [...properties, ...content]);
}

/** What takes the PAGE fields out of the paragraphs in an element, without those in designs. */
function fieldRemovals(parent: XmlElement): Removal[] {
	return childElements(parent).flatMap((child): Removal[] => {
		if (isNumber(child)) return [];
		const inside = fieldRemovals(child);
		const holdsPage = child.name === "w:p" && pageStretches(readInline(child).pieces).length > 0;
		return holdsPage ? [...inside, [child, withoutPageFields]] : inside;
	});
}

/** The package with some elements of a part taken out or changed. */
function withRemovals(
	pack: OfficePackage,
	part: string,
	removals: readonly Removal[],
): OfficePackage {
	if (removals.length === 0) return pack;
	const changes = removals.map(
		([each, change]) => [{ element: each, story: { part } }, change] as const,
	);
	return changeParagraphs({ pack }, new Map(changes));
}

/** The package without the page number designs that stand by themselves in a header or footer. */
export function withoutPlacedNumbers(pack: OfficePackage, part: string): OfficePackage {
	return withRemovals(pack, part, designRemovals(readPart(pack, part), isPlacedNumber));
}

/** The paths of the headers and footers of a section, of all kinds and those it takes from the one before. */
function headerParts({ pack, main }: OpenDocument, section: OpenSection): string[] {
	const { headers, footers, shown } = section;
	const ids = [...Object.values(headers), ...Object.values(footers)];
	const own = relationshipsOf(pack, main).filter(({ id }) => ids.includes(id));
	const stories = [...Object.values(shown.header), ...Object.values(shown.footer)];
	const filled = stories.filter((story) => !isBlank(story));
	const paths = [...own.map(({ target }) => target), ...filled.map(({ part }) => part)];
	return paths.filter((path) => pack.parts.has(path));
}

/** The package without the page numbers in the headers and footers of some sections. */
export function withoutPageNumbers(
	document: OpenDocument,
	sections: readonly OpenSection[],
): OfficePackage {
	const parts = new Set(sections.flatMap((section) => headerParts(document, section)));
	return [...parts].reduce((pack, part) => {
		const root = readPart(pack, part);
		return withRemovals(pack, part, [...designRemovals(root, isNumber), ...fieldRemovals(root)]);
	}, document.pack);
}
