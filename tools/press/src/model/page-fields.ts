import type { Piece } from "./inline.ts";

/** What the fields on a page that tell of pages read there. */
export interface PageNumbers {
	/** The page's place in the document, from 1. */
	readonly page: number;
	/** The number it has as its section counts its pages. */
	readonly number: number;
	/** That number as the page shows it, in its section's format and after its chapter's. */
	readonly text: string;
	/** How many pages the document has. */
	readonly pages: number;
}

/** What a field that tells of pages reads, or undefined for another field. */
function pageValue(code: string, { text, pages }: PageNumbers): string | undefined {
	const [name = ""] = code.trim().split(/\s/);
	if (name.toUpperCase() === "PAGE") return text;
	return name.toUpperCase() === "NUMPAGES" ? String(pages) : undefined;
}

/** The codes of fields that read what they tell of as it is, whatever formatting they keep. */
const PLAIN_CODE = /^\w+(\s+\\\*\s*MERGEFORMAT)?$/i;

/** The name of a field, such as PAGE, or undefined for one whose code asks for another look of what it reads. */
export function plainFieldName(code: string): string | undefined {
	return PLAIN_CODE.test(code) ? code.split(/\s/)[0]?.toUpperCase() : undefined;
}

/** What a field that reads the numbers of pages as they are shows on a page, or undefined for another field. */
export function plainPageText(code: string, numbers: PageNumbers): string | undefined {
	return PLAIN_CODE.test(code) ? pageValue(code, numbers) : undefined;
}

/** What a piece of text reads on a page where it is the result of a field that tells of pages, all of it in the field's first piece, or undefined for other text. */
export function pageFieldText(
	{ field, start }: Pick<Piece, "field" | "start">,
	numbers: PageNumbers | undefined,
): string | undefined {
	if (field === undefined || numbers === undefined) return undefined;
	const value = pageValue(field.code, numbers);
	if (value === undefined) return undefined;
	return start === field.start ? value : "";
}
