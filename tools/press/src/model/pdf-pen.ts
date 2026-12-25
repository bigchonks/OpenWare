import type { Layout } from "./layout.ts";
import type { Canvas } from "./pdf-canvas.ts";
import type { PdfFonts } from "./pdf-fonts.ts";
import type { PdfImages } from "./pdf-images.ts";
import type { PdfLinks } from "./pdf-links.ts";
import type { PdfStructure } from "./pdf-structure.ts";
import type { PdfTags } from "./pdf-tags.ts";

/** What the pages of a document are drawn with. */
export interface Pen {
	/** The sheet that is drawn on. */
	readonly canvas: Canvas;
	readonly layout: Layout;
	readonly fonts: PdfFonts;
	readonly images: PdfImages;
	readonly tags: PdfTags;
	readonly structure: PdfStructure;
	readonly links: PdfLinks;
	/** Whether tracked changes and comments show. */
	readonly markup: boolean;
}
