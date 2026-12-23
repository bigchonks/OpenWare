import type { Theme } from "../../harness/office/theme.ts";
import type { LevelSpec } from "./docx-lists.ts";
import type { ObjectSpec } from "./docx-objects.ts";

// The description a document is written from (docx-write.ts). Every field left out is what Press
// itself gives a new document.

/** Text with formatting of its own. "\t", "\v" and "\f" are a tab, a line break and a page break. */
export interface RunSpec {
	readonly text: string;
	readonly bold?: boolean;
	readonly italic?: boolean;
	/** w:u's w:val, such as single. */
	readonly underline?: string;
	readonly strike?: boolean;
	readonly hidden?: boolean;
	readonly font?: string;
	/** Points. */
	readonly size?: number;
	/** #RRGGBB, or a theme colour as w:themeColor names it, such as accent2. */
	readonly colour?: string;
	/** w:highlight's w:val, such as yellow. */
	readonly highlight?: string;
	/** A character style by its name, such as Strong. */
	readonly style?: string;
	/** Further w:rPr children, each a whole element. */
	readonly properties?: readonly string[];
	/** The author of a tracked insertion, deletion or change of formatting (to this from none). */
	readonly inserted?: string;
	readonly deleted?: string;
	readonly formatted?: string;
	/** The number, from 1, of the comment on it in the document's `comments`; neighbours with the same one are one range. */
	readonly comment?: number;
	/** A bookmark round it and its neighbours with the same one. */
	readonly bookmark?: string;
	/** A web address, or # and a bookmark's name. It takes the style Hyperlink unless `style` is given. */
	readonly link?: string;
}

/** What stands in a paragraph: text, a drawing, a field with the result it shows, a note's mark, or raw elements. */
export type InlineSpec =
	| string
	| RunSpec
	| { readonly object: ObjectSpec }
	| { readonly field: string; readonly result: string; readonly simple?: boolean }
	| { readonly footnote: string }
	| { readonly endnote: string }
	| { readonly xml: string };

export interface ParagraphSpec {
	/** Its text: a string, or a list of what stands in it. */
	readonly text?: string | readonly InlineSpec[];
	/** Its style by its name, Normal unless given, or List Paragraph for one in a list. */
	readonly style?: string;
	readonly align?: "left" | "centre" | "right" | "justified" | "distributed";
	/** Points; firstLine below 0 hangs. */
	readonly indent?: {
		readonly left?: number;
		readonly right?: number;
		readonly firstLine?: number;
	};
	/** Points before and after, and lines. */
	readonly spacing?: { readonly before?: number; readonly after?: number; readonly line?: number };
	readonly pageBreakBefore?: boolean;
	/** The list it is in: bullets, numbers or a name of the document's `lists`; one name is one list. */
	readonly list?: string;
	/** Its level in the list, from 1. */
	readonly level?: number;
	/** Further w:pPr children, each a whole element. */
	readonly properties?: readonly string[];
	/** The author of a tracked insertion or deletion of its mark. */
	readonly inserted?: string;
	readonly deleted?: string;
	/** It ends a section with this page setup; the document's own `page` is its last section's. */
	readonly section?: PageSpec;
}

export interface CellSpec {
	readonly text?: string | readonly BlockSpec[];
	/** The columns it spans. */
	readonly span?: number;
	/** start for the first of cells merged down, continue for those below it. */
	readonly merge?: "start" | "continue";
	/** Further w:tcPr children. */
	readonly properties?: readonly string[];
}

export interface TableSpec {
	readonly rows: readonly (readonly (string | CellSpec)[])[];
	/** Points; equal columns 451.3 pt wide together unless given. */
	readonly columns?: readonly number[];
	/** Its table style by its name, Table Grid unless given. */
	readonly style?: string;
	/** Repeat row 1 as header row. */
	readonly repeatHeader?: boolean;
	/** Further w:tblPr children. */
	readonly properties?: readonly string[];
}

/** A paragraph (a string is a Normal one), a table, or a raw element. */
export type BlockSpec = string | ParagraphSpec | TableSpec | { readonly xml: string };

/** A header's or footer's content: a string is one paragraph in the style Header or Footer. */
export type HeaderSpec = string | readonly BlockSpec[];

/** A section's page setup, A4 portrait with 72 pt margins unless given. */
export interface PageSpec {
	readonly width?: number;
	readonly height?: number;
	readonly margins?: Partial<
		Record<"top" | "bottom" | "left" | "right" | "header" | "footer", number>
	>;
	/** How it starts, as w:type names it: nextPage, continuous, evenPage or oddPage. */
	readonly start?: string;
	readonly columns?: number;
	readonly header?: HeaderSpec;
	readonly footer?: HeaderSpec;
	/** Its first page's own, which turn Different First Page on. */
	readonly firstHeader?: HeaderSpec;
	readonly firstFooter?: HeaderSpec;
	/** Even pages' own, which turn Different Odd & Even Pages on. */
	readonly evenHeader?: HeaderSpec;
	readonly evenFooter?: HeaderSpec;
	/** Further w:sectPr children, in their place in the schema's order after w:cols. */
	readonly properties?: readonly string[];
}

export interface CommentSpec {
	readonly author: string;
	readonly text: string;
	readonly resolved?: boolean;
	readonly replies?: readonly { readonly author: string; readonly text: string }[];
}

export interface DocSpec {
	/** The theme, Openware unless given. */
	readonly theme?: Theme;
	/** What the main part is: a document (.docx, the default) or a template (.dotx). */
	readonly kind?: "docx" | "dotx";
	readonly blocks: readonly BlockSpec[];
	/** The page setup of the only section, or the last one. */
	readonly page?: PageSpec;
	/** Lists by the name paragraphs give; bullets and numbers are there without it. */
	readonly lists?: Readonly<Record<string, readonly LevelSpec[]>>;
	readonly comments?: readonly CommentSpec[];
	/** dc:creator and dc:title. */
	readonly author?: string;
	readonly title?: string;
	/** The content of customXml/item1.xml, a custom XML part. */
	readonly customXml?: string;
	/** Whole w:style elements to add, for the styles of the test's own. */
	readonly styles?: readonly string[];
	/** Whole elements to add to word/settings.xml, such as <w:trackRevisions/>. */
	readonly settings?: readonly string[];
}
