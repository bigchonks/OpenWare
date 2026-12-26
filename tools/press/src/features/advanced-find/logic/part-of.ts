import type { PressIn } from "@openware/tool-sdk/headless";

/** The parts of a document that hold text, besides what is selected. */
export type DocumentPart =
	| "Main Document"
	| "Headers and Footers"
	| "Text Boxes"
	| "Footnotes"
	| "Endnotes"
	| "Comments";

/** What names a text of each part but the main document. */
const NAMED: readonly (readonly [key: string, part: DocumentPart])[] = [
	["header", "Headers and Footers"],
	["footer", "Headers and Footers"],
	["object", "Text Boxes"],
	["footnote", "Footnotes"],
	["endnote", "Endnotes"],
	["comment", "Comments"],
];

/** The part of the document that a text is in, with the cells of its tables. */
export function partOf(where: PressIn | null): DocumentPart {
	if (where === null) return "Main Document";
	if ("table" in where) return partOf(where.in ?? null);
	return NAMED.find(([key]) => key in where)?.[1] ?? "Main Document";
}
