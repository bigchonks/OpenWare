/** What a piece of a transition shows: the slide before, the slide after, or plain black or white. */
export type Sheet = "before" | "after" | "black" | "white";

/** Which part of a slide a piece shows: all of it, its background, what lies on that, or its object at a place among them. */
export type SheetPart = "slide" | "background" | "content" | number;

/** How a piece is drawn, as CSS values. */
export interface PieceLook {
	/** The path that the piece is cut to, in pixels of the slide. */
	readonly path?: string;
	/** Whether what lies between two outlines of the path is kept, not what lies in both. */
	readonly isHollow?: boolean;
	readonly transform?: string;
	/** What the transform turns and scales about. Left out, the middle of the slide. */
	readonly origin?: string;
	readonly opacity?: number;
	/** How light it is drawn: 1 as it is, 0 black. */
	readonly light?: number;
	/** Whether it shows from its front alone. */
	readonly isOneSided?: boolean;
	/** How far in front of the other pieces it lies. */
	readonly layer?: number;
}

/** A slide or a part of one as a transition draws it at a moment. */
export interface Piece {
	readonly sheet: Sheet;
	readonly part: SheetPart;
	readonly look: PieceLook;
}

/** A moment of a transition. */
export interface Moment {
	/** How far it has come, from 0 to 1, starting and ending slowly. */
	readonly share: number;
	/** The size of the slides, in pixels. */
	readonly width: number;
	readonly height: number;
	readonly options: ReadonlySet<string>;
	/** Where the slide after comes from: -1 or 1 across for left or right, and down for top or bottom. */
	readonly from: { readonly x: number; readonly y: number };
}

/**
 * Draws a transition at a moment, its pieces from back to front. It gives the same pieces at every
 * moment, with other looks, so that what they show is drawn once.
 */
export type Drawing = (moment: Moment) => Piece[];

/** A piece showing a whole slide, or a part of it. */
export function piece(sheet: Sheet, look: PieceLook = {}, part: SheetPart = "slide"): Piece {
	return { sheet, part, look };
}
