import { type FontFace, faceHolding } from "./fonts.ts";
import type { Area, Corner, LineLook, Matrix, Paint } from "./pdf-canvas.ts";
import type { Surface } from "./pdf-pen.ts";
import { missingBox, type PlacedCharacter, type PlainText, placedCharacters } from "./pdf-text.ts";
import type { PictureLook } from "./picture-look.ts";

/** Characters of one font on one baseline, each at a place of its own, or a ligature. */
interface TextMark {
	readonly kind: "text";
	text: string;
	/** Where each of its UTF-16 units stands, or the first alone where those after it are one with it. */
	readonly lefts: number[];
	readonly baseline: number;
	readonly face: FontFace;
	readonly size: number;
	readonly colour: string;
	/** The tags of the OpenType features that it is drawn with. */
	readonly features: string;
	/** The width of its characters in per cent of the font's. */
	readonly scale: number;
}

/** Something drawn on a sketch, in points. */
export type Mark =
	| { readonly kind: "group"; readonly matrix: Matrix; readonly marks: readonly Mark[] }
	/** Some marks that let what is behind them through. */
	| { readonly kind: "faded"; readonly opacity: number; readonly marks: readonly Mark[] }
	/** What shows of some marks inside an area. */
	| { readonly kind: "window"; readonly area: Area; readonly marks: readonly Mark[] }
	/** What shows of some marks inside an SVG path. */
	| { readonly kind: "cut"; readonly path: string; readonly marks: readonly Mark[] }
	| {
			readonly kind: "path";
			readonly path: string;
			readonly fill: Paint | undefined;
			readonly outline: LineLook | undefined;
	  }
	| {
			readonly kind: "picture";
			readonly path: string;
			readonly area: Area;
			/** What changes how it looks, but for its transparency as a whole. */
			readonly look: PictureLook | undefined;
	  }
	| TextMark;

/** Keeps what is drawn on it as marks, which the interface shows, where a canvas writes it to a PDF. */
export class Sketch implements Surface {
	/** What is drawn so far, or inside the matrix or window that is drawn in now. */
	marks: Mark[] = [];

	within(matrix: Matrix, draw: () => void): void {
		this.marks.push({ kind: "group", matrix, marks: this.drawnBy(draw) });
	}

	clipped(area: Area, draw: () => void): void {
		this.marks.push({ kind: "window", area, marks: this.drawnBy(draw) });
	}

	withinPath(path: string, draw: () => void): void {
		this.marks.push({ kind: "cut", path, marks: this.drawnBy(draw) });
	}

	faded(opacity: number, draw: () => void): void {
		this.marks.push({ kind: "faded", opacity, marks: this.drawnBy(draw) });
	}

	fillArea({ left, top, width, height }: Area, fill: Paint): void {
		const [right, bottom] = [left + width, top + height];
		const path = `M${left} ${top}L${right} ${top}L${right} ${bottom}L${left} ${bottom}Z`;
		this.path(path, fill, undefined);
	}

	line(from: Corner, to: Corner, look: LineLook): void {
		this.path(`M${from.left} ${from.top}L${to.left} ${to.top}`, undefined, look);
	}

	path(path: string, fill: Paint | undefined, outline: LineLook | undefined): void {
		this.marks.push({ kind: "path", path, fill, outline });
	}

	picture(path: string, area: Area, look?: PictureLook): void {
		this.marks.push({ kind: "picture", path, area, look });
	}

	/** Draws text at the places that its layout gives its characters, without its spaces. */
	write(drawn: PlainText): void {
		const { size, baseline, colour, features = "", scale = 100 } = drawn;
		let run: TextMark | undefined;
		for (const placed of placedCharacters(drawn)) {
			const { character, left } = placed;
			if (character.trim() === "") continue;
			const face = faceHolding(drawn.face, character);
			if (face?.bytes === undefined) {
				this.missing(drawn, placed);
				continue;
			}
			const isJoined = [...character].length > 1;
			if (run?.face !== face || isJoined) {
				const look = { baseline, face, size, colour, features, scale };
				run = { kind: "text", text: "", lefts: [], ...look };
				this.marks.push(run);
			}
			run.text += character;
			run.lefts.push(...Array.from({ length: isJoined ? 1 : character.length }, () => left));
			if (isJoined) run = undefined;
		}
	}

	/** Draws a box for a character that no loaded font holds. */
	private missing(drawn: PlainText, placed: PlacedCharacter): void {
		const box = missingBox(drawn, placed);
		if (box !== undefined) this.path(box.path, undefined, box.outline);
	}

	private drawnBy(draw: () => void): Mark[] {
		const around = this.marks;
		this.marks = [];
		draw();
		const drawn = this.marks;
		this.marks = around;
		return drawn;
	}
}
