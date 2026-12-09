/** The name of a file of pages taken from `document`: alpha.pdf gives alpha-pages.pdf. */
export function extractName(document: string): string {
	return `${document.replace(/\.pdf$/i, "")}-pages.pdf`;
}
