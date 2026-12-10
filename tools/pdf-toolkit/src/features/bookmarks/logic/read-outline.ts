import {
	PDFArray,
	PDFDict,
	type PDFDocument,
	PDFHexString,
	PDFName,
	type PDFObject,
	PDFString,
} from "pdf-lib";

/** A top-level bookmark: its title and the index of the page it points to. */
export interface OutlineEntry {
	title: string;
	index: number;
}

function itemTitle(item: PDFDict): string {
	const title = item.lookup(PDFName.of("Title"));
	return title instanceof PDFString || title instanceof PDFHexString ? title.decodeText() : "";
}

function itemTarget(item: PDFDict): PDFObject | undefined {
	const dest = item.lookup(PDFName.of("Dest"));
	if (dest) return dest;
	const action = item.lookup(PDFName.of("A"));
	return action instanceof PDFDict ? action.lookup(PDFName.of("D")) : undefined;
}

function itemIndex(pdf: PDFDocument, item: PDFDict): number {
	const target = itemTarget(item);
	if (!(target instanceof PDFArray)) return -1;
	const ref = target.get(0);
	return pdf.getPages().findIndex((page) => page.ref === ref);
}

/** Reads the top-level bookmarks of `pdf`, skipping those that point to no page. */
export function readOutline(pdf: PDFDocument): OutlineEntry[] {
	const root = pdf.catalog.lookup(PDFName.of("Outlines"));
	const entries: OutlineEntry[] = [];
	let item = root instanceof PDFDict ? root.lookup(PDFName.of("First")) : undefined;
	while (item instanceof PDFDict) {
		const index = itemIndex(pdf, item);
		if (index !== -1) entries.push({ title: itemTitle(item), index });
		item = item.lookup(PDFName.of("Next"));
	}
	return entries;
}
