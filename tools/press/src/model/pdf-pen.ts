import type { Layout } from "./layout.ts";
import type { LinkTarget } from "./link-target.ts";
import type { Area, Canvas } from "./pdf-canvas.ts";
import type { PdfStructure } from "./pdf-structure.ts";
import type { Tag } from "./pdf-tags.ts";
import type { PlainText } from "./pdf-text.ts";
import type { PictureLook } from "./picture-look.ts";

/** What lines, shapes and areas are drawn on, in points from its top-left corner. */
export type Surface = Pick<
	Canvas,
	"within" | "clipped" | "withinPath" | "faded" | "fillArea" | "line" | "path"
>;

/** What of a document is drawn beside its text. */
export interface DrawnParts {
	/** Whether shapes, text boxes and floating pictures are drawn. */
	readonly drawings: boolean;
	readonly highlight: boolean;
	/** The colour of the pages, or null for that of the paper. */
	readonly background: string | null;
}

/** What the pages of a document are drawn with: on a sheet of a PDF, or on a sketch of one that the interface shows. */
export interface Pen {
	/** The sheet that is drawn on. */
	readonly canvas: Surface;
	readonly layout: Layout;
	readonly structure: PdfStructure;
	/** Whether tracked changes and comments show. */
	readonly markup: boolean;
	readonly parts: DrawnParts;
	/** Draws what is part of an element, or what is no part of the text where that is undefined. Such drawing never holds other. */
	mark(tag: Tag | undefined, draw: () => void): void;
	write(text: PlainText): void;
	/** What draws the picture at a path over an area, with a look where it has one, or undefined for one that is damaged or cannot be drawn. */
	pictureAt(path: string, look?: PictureLook): ((area: Area) => void) | undefined;
	/** Has an area of the drawing lead somewhere. */
	link(area: Area, target: LinkTarget, tag: Tag | undefined): void;
	/** Remembers where a page of the document is drawn, by its place from 0. Its corner is that of the canvas now. */
	startPage(place: number): void;
}
