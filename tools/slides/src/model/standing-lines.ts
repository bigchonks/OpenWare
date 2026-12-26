import type { PlacedPiece } from "./laid-pieces.ts";
import { heightIn, widthIn } from "./measured-text.ts";
import { type LaidLine, PICTURE_DROP } from "./text-layout.ts";

/** The left side and the width in points of the strip that a line's letters stand in. */
interface Strip {
	readonly left: number;
	readonly width: number;
}

/** A piece's letters, each a line of its own in the middle of the strip. */
function standingLetters(line: LaidLine, piece: PlacedPiece, strip: Strip): LaidLine[] {
	const { face, format } = piece;
	const letters = [...piece.text];
	const advance = piece.width / letters.length;
	const ascent = (face.font.ascent / face.font.unitsPerEm) * format.size;
	return letters.map((text, index) => {
		const top = piece.x + index * advance;
		const width = widthIn(face, text, format.size);
		return {
			paragraph: line.paragraph,
			top,
			bottom: top + heightIn(face, format.size),
			baseline: top + ascent,
			pieces: [{ ...piece, text, width, x: strip.left + (strip.width - width) / 2 }],
			picture: null,
		};
	});
}

/** A line's bullet picture as a line of its own in the middle of the strip. */
function standingPicture(line: LaidLine, strip: Strip): LaidLine[] {
	const { picture } = line;
	if (picture === null) return [];
	const { x: top, side } = picture;
	const baseline = top + side * (1 - PICTURE_DROP);
	const x = strip.left + (strip.width - side) / 2;
	return [{ ...line, top, bottom: top + side, baseline, pieces: [], picture: { ...picture, x } }];
}

/**
 * Stands the letters of lines upright, one below the other. What was a line's distance from the top of
 * the text is now its distance from the left, or to the left of 0 where lines follow each other leftwards.
 */
export function standingLines(lines: readonly LaidLine[], isLeftwards: boolean): LaidLine[] {
	return lines.flatMap((line) => {
		const strip = {
			left: isLeftwards ? -line.bottom : line.top,
			width: line.bottom - line.top,
		};
		return [
			...standingPicture(line, strip),
			...line.pieces.flatMap((piece) => standingLetters(line, piece, strip)),
		];
	});
}
