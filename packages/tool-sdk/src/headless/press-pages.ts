// Part E of the spec, pages and views (press.margins to press.page-number-formats, and press.views to press.outline): the fields its criteria
// read, added to the core's interfaces in the block below.
import type { PressView } from "./press.ts";

declare module "./press.ts" {
	interface PressDocument {
		// press.margins
		/** True while mirror margins are on, by Margins > Mirrored or Page Setup's Multiple pages. */
		readonly mirrorMargins: boolean;
		// press.hyphenation
		readonly hyphenation: PressHyphenation;
	}

	interface PressSection {
		// press.breaks
		/** The numbers of its first and last body paragraph, from 1; the paragraph that a section break ends is the last one of the section before the break. */
		readonly first: number;
		readonly last: number;
		// press.page-setup
		/** The gutter in points, 0 without one; `margins` leaves it out. */
		readonly gutter: number;
		/** Vertical alignment of the text, as Page Setup names it. */
		readonly verticalAlignment: "Top" | "Centre" | "Justified" | "Bottom";
		// press.columns
		/** Its columns from left to right; one, as wide as the text between the margins, for a section without columns. */
		readonly columns: readonly PressColumn[];
		// press.headers
		/** The kinds of its headers that are linked to the previous section's: primary always counts, first and even while they are switched on. Empty in section 1. */
		readonly linkedHeaders: readonly PressHeaderKind[];
		/** The same for its footers. */
		readonly linkedFooters: readonly PressHeaderKind[];
	}

	interface PressPage {
		// press.margins
		/** The margins as drawn on this page: with mirrored margins left is the inside one on odd pages and the outside one on even pages. The gutter is left out. */
		readonly margins: PressMargins;
		// press.headers
		/**
		 * The text of the header this page shows (its section's first, even or primary one), its
		 * paragraphs joined by "\n", with each field as it reads on this page, such as 3 for PAGE on
		 * page 3; an alignment tab is "\t" and a prompt its words, such as [Type here]. Text in the
		 * header's objects is left out. Empty when the header is empty.
		 */
		readonly header: string;
		/** The same for the footer this page shows. */
		readonly footer: string;
		// press.page-numbers
		/** The text boxes and shapes with text that stand in the header and footer this page shows, in the order of `objects`; empty without one. */
		readonly headerObjects: readonly PressHeaderObject[];
	}

	interface PressParagraph {
		// press.line-numbers
		/** The line number drawn beside its first line; null when that line shows none, as when lines are not numbered, the paragraph is suppressed, or Count by skips the number. */
		readonly lineNumber: number | null;
		// press.outline
		/** True while it does not show because it is under a collapsed heading or Show Level leaves it out, in any view; false for one that shows. */
		readonly folded: boolean;
	}

	interface PressState {
		// press.header-options
		/** False while a header or footer is edited with Show Document Text off, so that the body text is hidden; true otherwise. */
		readonly documentTextShown: boolean;
		// press.zoom
		/** The zoom of the view shown, the active pane's while the window is split. */
		readonly zoom: PressZoom;
		// press.views
		/** Read Mode's screen and settings, or null outside Read Mode. */
		readonly reading: PressReading | null;
		// press.navigation-pane
		readonly navigation: PressNavigation;
		// press.ruler-gridlines
		/** True while View > Ruler is on, also in Outline view, which hides the rulers. */
		readonly rulers: boolean;
		/** True while the drawing grid shows. */
		readonly gridlines: boolean;
		// press.focus
		/** True while Focus is on. */
		readonly focusMode: boolean;
		/** True while Switch Modes draws the pages dark. */
		readonly darkPages: boolean;
		/** How the pages follow each other in Print Layout, as View > Page Movement checks it; another view keeps it. */
		readonly pageMovement: "vertical" | "side-to-side";
		// press.immersive-reader
		/** The Immersive Reader's settings and text, or null while it is off. */
		readonly immersiveReader: PressImmersiveReader | null;
		// press.split-window
		/** The panes of the document's area, the upper one first: two while the window is split, otherwise one with a share of 100. */
		readonly panes: readonly PressPane[];
		/** The part of the window that has the keyboard focus: document is the document, its upper pane while it is split. */
		readonly focusedPart: PressWindowPart;
	}
}

/** The document's hyphenation, as the Hyphenation dialog shows it. */
export interface PressHyphenation {
	/** Whether words are hyphenated automatically. */
	readonly automatic: boolean;
	/** Hyphenate words in CAPS. */
	readonly capitals: boolean;
	/** The most lines in a row that may end in an automatic hyphen; 0 for no limit. */
	readonly limit: number;
}

export interface PressColumn {
	/** Its width in points. */
	readonly width: number;
	/** The space between it and the next column in points; 0 for the last one. */
	readonly spacing: number;
}

/** An object of a header or footer, as one page shows it. */
export interface PressHeaderObject {
	/** Its name, as `objects` gives it. */
	readonly name: string;
	/** Its text, paragraphs joined by "\n", with each field as it reads on this page. */
	readonly text: string;
}

export interface PressZoom {
	/** The zoom in per cent, 100 for 100 %; with a fit, the one it comes to in the window, 1,280 x 720 pixels in a headless session. */
	readonly percent: number;
	/** What the zoom fits to the window, or none for a percentage set. */
	readonly fit: "none" | "page-width" | "text-width" | "whole-page" | "many-pages";
	/** The pages beside each other and the rows of pages that many-pages fits; both 1 for the others. */
	readonly across: number;
	readonly down: number;
}

export interface PressReading {
	/** The screen shown, from 1. */
	readonly screen: number;
	/** The number of screens the text takes. */
	readonly screens: number;
	/** The settings, as view.read-options names them. */
	readonly columnWidth: "narrow" | "default" | "wide";
	readonly pageColour: "none" | "sepia" | "inverse";
	readonly layout: "column" | "paper";
}

export interface PressNavigation {
	/** True while the Navigation pane shows. */
	readonly shown: boolean;
	/** The pane's selected tab, or the one it opens on while it is hidden. */
	readonly tab: "headings" | "pages" | "results";
	/** The document's headings in order, as the Headings tab lists them with every level expanded, kept also while the pane is hidden; a heading's number in the outline commands is its place here, from 1. */
	readonly headings: readonly PressHeading[];
}

export interface PressHeading {
	readonly text: string;
	/** Its level, from 1 to 9. */
	readonly level: number;
	/** The number of its paragraph in the body, from 1. */
	readonly paragraph: number;
}

export interface PressImmersiveReader {
	/** The settings, as the values of the view.reader commands name them. */
	readonly columnWidth: "very-narrow" | "narrow" | "moderate" | "wide";
	/** none, sepia or inverse, or a colour chosen as #RRGGBB. */
	readonly pageColour: string;
	/** The number of lines kept bright: none, 1, 3 or 5. */
	readonly lineFocus: "none" | 1 | 3 | 5;
	readonly textSpacing: boolean;
	readonly syllables: boolean;
	/** The text of each body paragraph as the reader draws it, in order, with "\u00B7" between the syllables of a word while Syllables is on; its paragraphs in tables are left out. */
	readonly paragraphs: readonly string[];
}

export interface PressPane {
	/** Its share of the height in per cent. */
	readonly share: number;
	/** True for the pane that the views, the zoom, scrolling and the movement keys act on. */
	readonly active: boolean;
	readonly view: PressView;
	readonly zoom: PressZoom;
	/** The page at the top of the pane, from 1. */
	readonly page: number;
}

/** The parts of the window F6 goes through; task-pane is the side panel. */
export type PressWindowPart =
	| "document"
	| "lower-pane"
	| "task-pane"
	| "status-bar"
	| "menu-bar"
	| "toolbar-row"
	| "navigation-pane";
