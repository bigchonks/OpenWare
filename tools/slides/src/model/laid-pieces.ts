import type { SlidesColour } from "@openware/tool-sdk/headless";
import type { MeasuredCharacter } from "./measured-text.ts";
import type { TextFace } from "./text-faces.ts";
import type { TextShadow } from "./text-shadow.ts";

/** How a stretch of text is drawn. */
interface PieceFormat {
	/** The size of its letters in points, as drawn. */
	readonly size: number;
	/** The size that its lines are drawn for, which small capitals share with the others. */
	readonly ruleSize: number;
	/** The size that its line of text is as high as, which raised text shares with the rest. */
	readonly lineSize: number;
	/** How far above the line it is drawn, in points. */
	readonly raise: number;
	/** What is added after each character, in points. */
	readonly spacing: number;
	readonly colour: SlidesColour;
	/** none, or the underline's style as a:rPr's u names it. */
	readonly underline: string;
	/** The colour of its underline, or null for the text's own. */
	readonly underlineColour: SlidesColour | null;
	/** noStrike, sngStrike or dblStrike. */
	readonly strike: string;
	/** The colour behind it, if any. */
	readonly highlight: SlidesColour | null;
	readonly shadow: TextShadow | null;
}

/** A character of a line, with how it is drawn. */
export interface LaidCharacter extends MeasuredCharacter {
	readonly format: PieceFormat;
}

/** Characters next to each other that are drawn as one. */
export interface Piece {
	readonly text: string;
	readonly width: number;
	readonly face: TextFace;
	readonly format: PieceFormat;
}

/** A piece where its line draws it, in points from the text's left. */
export interface PlacedPiece extends Piece {
	readonly x: number;
}

/** A line's pieces, and the free width around and between them. Lengths are points. */
export interface PieceRow {
	readonly pieces: readonly Piece[];
	/** Where the first piece starts, or for a line from right to left where it ends. */
	readonly start: number;
	/** What is added to each space, as justified lines do. */
	readonly stretch: number;
	readonly isRightToLeft: boolean;
}

/** A tab shows nothing, and fonts draw it as a box. */
function isTab({ text }: Pick<Piece, "text">): boolean {
	return text === "\t";
}

function goesOn(last: Piece | undefined, next: LaidCharacter, splitsWords: boolean): boolean {
	if (last === undefined || last.face !== next.face || last.format !== next.format) return false;
	if (isTab(last) || isTab(next)) return false;
	return !(splitsWords && last.text.endsWith(" "));
}

/** The pieces that a line's characters are drawn in. With `splitsWords`, each word is a piece of its own, with the space after it. */
export function piecesOf(characters: readonly LaidCharacter[], splitsWords: boolean): Piece[] {
	const pieces: Piece[] = [];
	for (const character of characters) {
		const last = pieces.at(-1);
		if (last !== undefined && goesOn(last, character, splitsWords)) {
			const width = last.width + character.width;
			pieces[pieces.length - 1] = { ...last, text: last.text + character.text, width };
		} else {
			pieces.push(character);
		}
	}
	return pieces;
}

/** Places the pieces of a line one after the other, and leaves out those that show nothing. */
export function placedPieces({ pieces, start, stretch, isRightToLeft }: PieceRow): PlacedPiece[] {
	const placed: PlacedPiece[] = [];
	let used = 0;
	for (const piece of pieces) {
		const width = piece.width + (piece.text.endsWith(" ") ? stretch : 0);
		const x = isRightToLeft ? start - used - width : start + used;
		if (!isTab(piece)) placed.push({ ...piece, width, x });
		used += width;
	}
	return placed;
}
