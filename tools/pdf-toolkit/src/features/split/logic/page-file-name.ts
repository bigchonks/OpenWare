/** The name of one page's own PDF: page 2 of alpha.pdf is alpha-2.pdf. */
export function pageFileName(document: string, position: number): string {
	return `${document.replace(/\.pdf$/i, "")}-${position}.pdf`;
}
