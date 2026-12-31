/**
 * Press's state, which its headless session's state() returns. Lengths are points (72 per inch),
 * positions on a page are from its top-left corner, angles degrees clockwise, font sizes points
 * and colours #RRGGBB in upper case, as the spec (product/spec/press.yaml) writes them.
 *
 * Command ids are `<area>.<action>`, as the spec lists them. Paragraphs count from 1 in the text
 * that holds them, leaving out those inside its tables, and tables from 1. Characters count from 0
 * in a paragraph. PressIn says which text, as the `in` argument of text.place does. A command acts
 * on the selection, which tests make with text.place, text.select, table.select and object.select
 * first. open() is File > Open; save() writes the document as File > Save does, or another file
 * the spec's save options name (a template, a text file, a PDF).
 *
 * A problem, such as a file that cannot be read, rejects the call with the text the interface's
 * alert shows, changes nothing, and `problem` holds that text until the next call. A command whose
 * control is disabled now is listed in `disabled`, and running it changes nothing. A command whose
 * interface first asks a question, such as Save changes?, takes the answer as an arg; without it,
 * it changes nothing and rejects with the question.
 *
 * A session with nothing to restore starts with an empty document, Document1, on A4 in English
 * (United Kingdom). file.new does not count it, so the first one it makes is Document1 as well.
 *
 * Paragraphs, their text and offsets are the document's as the markup view chosen shows it: All
 * Markup, the first one, counts deleted text, No Markup leaves it out.
 *
 * The core below is what every part of the spec reads. Each part adds the fields its features need
 * in its own file, by module augmentation of these interfaces (see the files exported at the end).
 */

export interface PressState {
	readonly document: PressDocument;
	/** The body's paragraphs and tables in order. A table of contents, a cover page or another block content control gives the paragraphs it holds. */
	readonly body: readonly PressBlock[];
	/**
	 * Every other text of the document but the cells' (a table holds those): of each section, its
	 * headers then its footers (primary; first while Different First Page is on; even while
	 * Different Odd & Even Pages is on), then the footnotes, the endnotes, the texts of the objects
	 * that hold one, by the order of `objects`, and the comments' own. A header or footer without
	 * content is one empty paragraph in the style Header or Footer; a linked one is the text it
	 * shows, the previous section's.
	 */
	readonly texts: readonly PressText[];
	/**
	 * The document's objects: those in line with text in the order of the text, then the floating
	 * ones from back to front, those behind the text first. An object in a group or a canvas is in
	 * its `children` alone.
	 */
	readonly objects: readonly PressObject[];
	/** The pages in order, as Print Layout shows them and Export to PDF writes them, blank ones included. */
	readonly pages: readonly PressPage[];
	readonly selection: PressSelection;
	/** The other people who can change the document and have it open now, in no particular order; empty while nobody does. */
	readonly others: readonly PressOther[];
	/** The names of the changes Undo can take back, the newest first, such as Typing or Bold; empty after opening a file. */
	readonly undo: readonly string[];
	/** The names of the changes Redo can bring back, the next one first. */
	readonly redo: readonly string[];
	/** The view the View menu checks. */
	readonly view: PressView;
	/** What the status bar's Status reads, Page <n> of <N>: the page of the cursor or of the selected object, counted from the document's start, and the number of pages. */
	readonly status: string;
	/** The ids of the commands whose controls are disabled now, such as table.next-cell outside a table. */
	readonly disabled: readonly string[];
	/** The names of the toggle buttons in the toolbars and the status bar that read as pressed now, such as Bold, Centre, Bullets or Print Layout. */
	readonly pressed: readonly string[];
	/** The problem an alert shows now, such as a file that cannot be opened, or null when none does. */
	readonly problem: string | null;
	/** The open task pane's name, as the side panel's header names it, such as Styles, Format Shape or Mail Merge; null while none is open. */
	readonly taskPane: string | null;
	/** The open task pane's selected tab, such as Picture in Format Picture; null for a pane without tabs, or while none is open. */
	readonly taskPaneTab: string | null;
	/**
	 * The menu bar's buttons in order, as they are named: Outline in Outline view, then File, Edit,
	 * Insert, Draw, Format, Arrange, Design, Layout, References, Mailings, Review and View, then the
	 * contextual menus showing now (Table, Picture, Shape, Chart, SmartArt, Equation, Header &
	 * Footer), then Help.
	 */
	readonly menus: readonly string[];
}

export type PressView = "print-layout" | "web-layout" | "draft" | "read-mode" | "outline";

// The document

export interface PressDocument {
	/** The file it was opened from or last saved as, such as report.docx, or Document1 for a new one never saved. */
	readonly name: string;
	/** True while it has changes no save has written, so that File > New asks to save them. */
	readonly unsaved: boolean;
	readonly theme: PressTheme;
	/** Its sections in order, one at least. */
	readonly sections: readonly PressSection[];
}

export interface PressTheme {
	/** As Design > Themes names it, such as Openware or Harbor. */
	readonly name: string;
	readonly colours: PressThemeColours;
	/** The heading and body fonts, such as Inter. */
	readonly fonts: { readonly heading: string; readonly body: string };
}

/** The twelve theme colours as #RRGGBB, named as design.create-theme-colours names them. */
export interface PressThemeColours {
	readonly dark1: string;
	readonly light1: string;
	readonly dark2: string;
	readonly light2: string;
	readonly accent1: string;
	readonly accent2: string;
	readonly accent3: string;
	readonly accent4: string;
	readonly accent5: string;
	readonly accent6: string;
	readonly hyperlink: string;
	readonly followedHyperlink: string;
}

/** A section's page setup, as Layout > Page Setup shows it. */
export interface PressSection {
	/** The page's width and height as it stands, 595.3 x 841.9 for A4 portrait and 841.9 x 595.3 for A4 landscape. */
	readonly width: number;
	readonly height: number;
	readonly orientation: "portrait" | "landscape";
	/** The margins set, 72 on every side in a new document. With mirrored margins left is the inside one and right the outside one. */
	readonly margins: PressMargins;
}

export interface PressMargins {
	readonly top: number;
	readonly bottom: number;
	readonly left: number;
	readonly right: number;
}

export interface PressPage {
	/** The number of its section, from 1, the first of them on a page that holds several; a blank page before an odd or even one belongs to the section before it. */
	readonly section: number;
	/** Its width and height as drawn. */
	readonly width: number;
	readonly height: number;
	/**
	 * The body text drawn on it: the lines of each paragraph, tables' cells included, joined by one
	 * "\n" between paragraphs. A paragraph running over from the page before gives the part on this
	 * page. Hidden text is left out unless it shows, as are headers, footers, notes and the text of
	 * objects. Empty for a blank page.
	 */
	readonly text: string;
}

// Texts

/**
 * Which text a paragraph is in, as the `in` argument of text.place names it: a cell (`column`
 * counts the cells of the row; `in` names the text the table is in when that is not the body), a
 * header or footer of a section, a note or a comment by its number, or the text of an object. The
 * state uses null for the body, where the argument is left out.
 */
export type PressIn =
	| PressCellIn
	| { readonly header: PressHeaderKind; readonly section: number }
	| { readonly footer: PressHeaderKind; readonly section: number }
	| { readonly footnote: number }
	| { readonly endnote: number }
	| { readonly object: string }
	| { readonly comment: number };

/** A cell of a table, counting from 1; `in` is the text that holds the table, left out for the body. */
export interface PressCellIn {
	readonly table: number;
	readonly row: number;
	readonly column: number;
	readonly in?: PressIn;
}

export type PressHeaderKind = "primary" | "first" | "even";

export interface PressText {
	/** Which text it is, as text.place's `in` takes it. */
	readonly in: PressIn;
	/** Its paragraphs and tables in order. A note's first paragraph starts with its mark and a space; a comment's holds the comment's text alone, without its replies. */
	readonly blocks: readonly PressBlock[];
}

export type PressBlock = PressParagraph | PressTable;

export interface PressParagraph {
	readonly kind: "paragraph";
	/** Its paragraph style's name, such as Normal or Heading 1. */
	readonly style: string;
	/** How it is aligned, its own or its style's: as Format > Align checks it. */
	readonly align: "left" | "centre" | "right" | "justified" | "distributed";
	/** Its indents, its own or its style's or list's: the left and right one, and the first line's from the left one, less than 0 for a hanging indent. */
	readonly indent: {
		readonly left: number;
		readonly right: number;
		readonly firstLine: number;
	};
	/** Its spacing, its own or its style's: points before and after it, and its line spacing. */
	readonly spacing: {
		readonly before: number;
		readonly after: number;
		readonly line: PressLineSpacing;
	};
	/** Its bullet or number, or null for a paragraph in no list. */
	readonly list: PressListItem | null;
	/** Its runs in order, none for an empty paragraph. */
	readonly runs: readonly PressRun[];
	/** The formatting of its paragraph mark: what text typed into an empty paragraph takes. */
	readonly mark: PressTextFormat;
	/** The page it starts on, from 1; for a header or footer the first page that shows it. */
	readonly page: number;
}

export interface PressLineSpacing {
	/** multiple for Single, 1.5 lines, Double and Multiple; at-least and exactly as in the Paragraph dialog. */
	readonly rule: "multiple" | "at-least" | "exactly";
	/** Lines for multiple, 1.16 in Normal, within 0.01; points for the other two. */
	readonly value: number;
}

export interface PressListItem {
	/** The label drawn, such as 1., b) or •, never part of the paragraph's text; a picture bullet's is "\uFFFC". */
	readonly label: string;
	/** Its list level, from 1 to 9. */
	readonly level: number;
}

export interface PressTable {
	readonly kind: "table";
	/** Its table style's name, such as Table Grid. */
	readonly style: string;
	/** Its rows in order. */
	readonly rows: readonly PressRow[];
	/** The page it starts on, from 1. */
	readonly page: number;
}

export interface PressRow {
	/** Its cells in order. A cell that spans columns is one of them; one merged down is one in each row it covers. */
	readonly cells: readonly PressCell[];
}

export interface PressCell {
	/** Its paragraphs and nested tables in order, one paragraph at least; none in the rows below the first of a cell merged down, whose text that first one holds. */
	readonly blocks: readonly PressBlock[];
}

/** The formatting text shows, its own or what its styles, its table and the document's defaults give it. */
export interface PressTextFormat {
	/** The font as the Font box names it, the theme's fonts resolved, such as Inter; a font Press does not bundle keeps its name. */
	readonly font: string;
	readonly size: number;
	readonly bold: boolean;
	readonly italic: boolean;
	/** none, or the underline's style as w:u's w:val names it, such as single, words, double or wave. */
	readonly underline: string;
	/** Strikethrough is single, Double strikethrough double. */
	readonly strike: "none" | "single" | "double";
	readonly colour: PressColour;
}

export interface PressRun extends PressTextFormat {
	/**
	 * The run's text, each character counting one offset: a tab is "\t", a line break "\v", a page
	 * or column break "\f", and a note's mark, an equation and an object in line "\uFFFC". A field
	 * gives the characters of its result, also while its code shows.
	 */
	readonly text: string;
	/** Its character style's name, such as Hyperlink or Heading 1 Char, or null when it has none. */
	readonly style: string | null;
}

/** A colour as drawn, and the theme colour it follows, if any. */
export interface PressColour {
	/** The colour drawn, as #RRGGBB, through the document's theme; #000000 for Automatic text on a light background. */
	readonly hex: string;
	/** As the colour picker names it: Automatic, or the theme colour it follows, such as Accent 1 or Accent 2, Lighter 40%; null for a colour of its own. */
	readonly theme: string | null;
}

// Objects

/** A picture, shape, text box, chart, SmartArt graphic, equation or other object. */
export interface PressObject {
	/** Its name, as the Selection pane names it, such as Picture 1 or Text Box 3; an equation's is Equation <n>, from the document's start. */
	readonly name: string;
	readonly kind: PressObjectKind;
	/** Where it is anchored: its place in the line, or for a floating one the paragraph its anchor is in, with offset null. An object in a group or canvas has the group's. */
	readonly anchor: {
		readonly in: PressIn | null;
		readonly paragraph: number;
		readonly offset: number | null;
	};
	/** The page it is on, from 1; for one in a header or footer the first page that shows it. */
	readonly page: number;
	/** Its frame on that page before it is turned, whether it floats, is in line or is in a group. */
	readonly left: number;
	readonly top: number;
	readonly width: number;
	readonly height: number;
	/** Degrees clockwise, from 0 up to 360. */
	readonly rotation: number;
	readonly flipH: boolean;
	readonly flipV: boolean;
	/** How text goes round it, as arrange.wrap's style names it; an object in a group has the group's. */
	readonly wrapping: PressWrapping;
	/** The fill it shows, its own or its shape style's. */
	readonly fill: PressFill;
	/** The outline it shows, its own or its shape style's. */
	readonly line: PressLine;
	/** The objects a group or a canvas holds, back to front; empty for other objects. */
	readonly children: readonly PressObject[];
}

/** A text-box is any text box, WordArt included; a shape may hold text too. */
export type PressObjectKind =
	| "shape"
	| "text-box"
	| "connector"
	| "picture"
	| "group"
	| "canvas"
	| "chart"
	| "smartart"
	| "equation"
	| "ink"
	| "horizontal-line"
	| "signature-line"
	| "other";

export type PressWrapping =
	| "in-line"
	| "square"
	| "tight"
	| "through"
	| "top-and-bottom"
	| "behind"
	| "in-front";

export interface PressFill {
	/** No fill, a solid colour, a gradient, a picture or texture, a pattern, or its group's fill. */
	readonly kind: "none" | "solid" | "gradient" | "picture" | "pattern" | "group";
	/** A solid fill's colour; null for the other kinds. */
	readonly colour: PressColour | null;
}

export interface PressLine {
	/** No line, a solid colour or a gradient. */
	readonly kind: "none" | "solid" | "gradient";
	/** A solid line's colour; null for the other kinds. */
	readonly colour: PressColour | null;
	/** Its width in points; 0 with no line. */
	readonly width: number;
}

// The selection

/** Either a cursor or selected text, selected cells, or selected objects. */
export interface PressSelection {
	/** Where the cursor is: at the end of the selected text a movement key would move, or in the cell the selection of cells ended in; null while objects are selected, and while an equation or a SmartArt shape's text is edited. */
	readonly cursor: PressPlace | null;
	/** The selected text in the order of the document: one range, or several after select.add and its like. A cursor alone is one range with nothing in it; empty while cells or objects are selected. */
	readonly ranges: readonly PressRange[];
	/** The selected text: its paragraphs joined by "\n", with one at the end when it takes the last one's mark, a table's cells by "\t" and its rows by "\n"; empty for a cursor alone and for objects. */
	readonly text: string;
	/** The selected cells, row by row, as `in` names them; empty when no whole cells are selected. */
	readonly cells: readonly PressCellIn[];
	/** The names of the selected objects, in the order of `objects`; one selected inside its group alone. Empty while the cursor is in an object's text. */
	readonly objects: readonly string[];
	/** The page the cursor or the first selected object is on, from 1. */
	readonly page: number;
}

/** Another person in the document, and what they have selected (session.onPeople), each as `selection` gives this person's. */
export interface PressOther
	extends Pick<PressSelection, "cursor" | "ranges" | "cells" | "objects"> {
	readonly name: string;
	/** The colour that Openware gave them, as it gave it. */
	readonly colour: string;
}

/** A place between two characters, as text.place takes it. */
export interface PressPlace {
	/** The text it is in, or null for the body. */
	readonly in: PressIn | null;
	readonly paragraph: number;
	readonly offset: number;
}

/** Text from one place to a later one, keyed as text.select takes it, start and end put in the order of the text. A paragraph's mark is taken when it ends at offset 0 of the next one. */
export interface PressRange {
	/** The text it is in, or null for the body. */
	readonly in: PressIn | null;
	readonly paragraph: number;
	readonly start: number;
	/** The paragraph it ends in, `paragraph` itself when it is within one. */
	readonly to: number;
	readonly end: number;
}

/**
 * The options of save(), each optional: with none, save() writes the document as File > Save does,
 * under its name in the type it was opened or last saved as. Parts add the options of their
 * dialogs, such as Export to PDF's.
 */
export interface PressSaveOptions {
	/**
	 * What to write: docx, dotx, txt, md, rtf, odt or html saves the document as Save As does with
	 * that Save as type, and the document keeps the name and type from then on; pdf exports as
	 * File > Export does; thmx saves the current theme as Save Current Theme does.
	 */
	readonly format?: "docx" | "dotx" | "txt" | "md" | "rtf" | "odt" | "html" | "pdf" | "thmx";
	/** The file's name without its extension, as the dialog's File name gives it; left out, the document's. */
	readonly name?: string;
}

// Each part of the spec adds its fields in its own file, by module augmentation:
//
//   declare module "./press.ts" {
//   	interface PressObject {
//   		/** The text margins in points. */
//   		readonly margins: { readonly left: number; ... };
//   	}
//   }
//
// Types a part defines for its fields are exported from its file, and so from this module too.

export type * from "./press-arrange.ts";
export type * from "./press-files.ts";
export type * from "./press-mailings.ts";
export type * from "./press-media.ts";
export type * from "./press-pages.ts";
export type * from "./press-paragraph.ts";
export type * from "./press-references.ts";
export type * from "./press-review.ts";
export type * from "./press-shapes.ts";
export type * from "./press-sources.ts";
export type * from "./press-styles.ts";
export type * from "./press-tables.ts";
export type * from "./press-text.ts";
