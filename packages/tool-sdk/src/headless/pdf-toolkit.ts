/** The PDF toolkit's state, which its headless session's state() returns. */
export interface PdfState {
	/** The open document's name, the file it was opened from, such as alpha.pdf; null with none open. */
	readonly name: string | null;
	/** The document's pages in order, as the Pages list shows them. */
	readonly pages: readonly PdfPageState[];
	/** The positions of the selected pages, counting from 1, in document order. */
	readonly selected: readonly number[];
	/** The position of the page with the keyboard focus, counting from 1, or null when none has it. */
	readonly focused: number | null;
	/** The ids of the commands whose controls are disabled now, such as the page actions while no page is selected. */
	readonly disabled: readonly string[];
	/** The document's title, empty when it has none. */
	readonly title: string;
	/** The document's author, empty when it has none. */
	readonly author: string;
	/** The titles in the Bookmarks list, in page order. */
	readonly bookmarks: readonly string[];
	/** The Thumbnail size slider: its value and the smallest and largest values it allows. */
	readonly thumbnailSize: { readonly value: number; readonly min: number; readonly max: number };
	/** The problem an alert shows now, such as a file that cannot be read, or null when none does. */
	readonly problem: string | null;
}

export interface PdfPageState {
	/** The page's name in the Pages list, such as alpha.pdf page 2, alpha.pdf page 2 copy or Blank page 1. */
	readonly name: string;
	/** How far the page is turned clockwise, in degrees: 0, 90, 180 or 270. */
	readonly rotation: number;
	/** The size in pixels of the page's picture in its tile, with the page's shape turned by its rotation. */
	readonly picture: { readonly width: number; readonly height: number };
}
