import { type ChosenLayout, drawOnSheet } from "./chosen-pages.ts";
import type { OpenDocument } from "./open-document.ts";
import type { Pen } from "./pdf-pen.ts";
import type { PageSettings } from "./pdf-settings.ts";
import { PdfStructure } from "./pdf-structure.ts";
import { Tag } from "./pdf-tags.ts";
import { readPicture } from "./picture-file.ts";
import { layOutSheet } from "./sheet-layout.ts";
import { type Mark, Sketch } from "./sketch.ts";

/** What sheets are drawn on. */
const BLANK = { hex: "#FFFFFF" };

/** A sheet as it prints, in points. */
export interface SketchedSheet {
	readonly width: number;
	readonly height: number;
	readonly marks: readonly Mark[];
}

/** Whether a document holds a picture at a path that can be drawn. */
function holdsPicture({ pack }: OpenDocument, path: string): boolean {
	const bytes = pack.parts.get(path);
	return bytes instanceof Uint8Array && readPicture(bytes) !== undefined;
}

/** A pen that draws on a sketch, on which nothing leads anywhere and no elements are told apart. */
function penOn(canvas: Sketch, { layout }: ChosenLayout, markup: boolean): Pen {
	const { document } = layout;
	return {
		canvas,
		layout,
		markup,
		structure: new PdfStructure(document, new Tag("Document")),
		mark: (_, draw) => draw(),
		write: (text) => canvas.write(text),
		pictureAt: (path) =>
			holdsPicture(document, path) ? (area) => canvas.picture(path, area) : undefined,
		link: () => undefined,
		startPage: () => undefined,
	};
}

/** Draws the sheet that holds some pages, by their places from 0, just as the PDF has it. */
export function sketchSheet(
	chosen: ChosenLayout,
	places: readonly number[],
	settings: PageSettings,
): SketchedSheet {
	const pages = places.flatMap((place) => chosen.layout.pages[place] ?? []);
	const sheet = layOutSheet(pages, settings);
	const { width, height } = sheet;
	const sketch = new Sketch();
	sketch.fillArea({ left: 0, top: 0, width, height }, BLANK);
	drawOnSheet(penOn(sketch, chosen, settings.markup), places, sheet, chosen.cards);
	return { width, height, marks: sketch.marks };
}
