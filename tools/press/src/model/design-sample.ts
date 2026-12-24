import { currentDocument } from "./document.ts";
import { DESIGN_COLOURS, designText, type HeaderDesign } from "./header-designs.ts";
import type { HeaderSide } from "./header-place.ts";
import { samplePicture } from "./sample-picture.ts";
import { currentLayout } from "./state.ts";

/** The address of a picture that draws a design with the document's colours. */
export function designSample({ parts, look, line, fill }: HeaderDesign, side: HeaderSide): string {
	const { colours } = currentDocument().looks.theme;
	const colourOf = (colour: keyof typeof DESIGN_COLOURS) => colours[DESIGN_COLOURS[colour]];
	return samplePicture({
		texts: parts.map(({ at, pieces }) => ({
			at,
			pieces: pieces.map((piece) => {
				const { shade, ...own } = { ...look, ...piece.look };
				const text = designText(piece, 1, currentLayout().pages.length);
				const background = shade && colourOf(shade);
				return { ...own, text, colour: colourOf(own.colour), background };
			}),
		})),
		line: line && { ...line, colour: colourOf(line.colour) },
		fill: fill && colourOf(fill),
		isLineAbove: side === "footer",
	});
}
