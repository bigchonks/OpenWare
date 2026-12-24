import type { Piece } from "./inline.ts";

/** What the fields on a page that tell of pages read there. */
export interface PageNumbers {
	/** The page's number, from 1. */
	readonly page: number;
	/** How many pages the document has. */
	readonly pages: number;
}

/** The value of a field that tells of pages, or undefined for another field. */
function pageValue(code: string, { page, pages }: PageNumbers): number | undefined {
	const [name = ""] = code.trim().split(/\s/);
	if (name.toUpperCase() === "PAGE") return page;
	return name.toUpperCase() === "NUMPAGES" ? pages : undefined;
}

/** The codes of fields that tell of pages in plain numbers, whatever formatting they keep. */
const PLAIN_CODE = /^\w+(\s+\\\*\s*MERGEFORMAT)?$/i;

/** What a field that tells of pages in plain numbers reads on a page, or undefined for another field. */
export function plainPageText(code: string, numbers: PageNumbers): string | undefined {
	return PLAIN_CODE.test(code) ? pageValue(code, numbers)?.toString() : undefined;
}

/** What a piece of text reads on a page where it is the result of a field that tells of pages, all of it in the field's first piece, or undefined for other text. */
export function pageFieldText(
	{ field, start }: Pick<Piece, "field" | "start">,
	numbers: PageNumbers | undefined,
): string | undefined {
	if (field === undefined || numbers === undefined) return undefined;
	const value = pageValue(field.code, numbers);
	if (value === undefined) return undefined;
	return start === field.start ? String(value) : "";
}
