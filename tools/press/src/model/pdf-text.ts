import {
	beginText,
	endText,
	PDFHexString,
	PDFName,
	PDFOperator,
	PDFOperatorNames,
	type PDFRef,
	setFillingRgbColor,
	setFontAndSize,
	setTextMatrix,
} from "pdf-lib";
import { rgbOf } from "./colour-maths.ts";
import { advanceIn, type FontFace } from "./fonts.ts";
import type { Canvas } from "./pdf-canvas.ts";
import type { PdfFonts } from "./pdf-fonts.ts";

/** Text on one baseline. Lengths are points. */
export interface PlainText {
	readonly text: string;
	readonly face: FontFace;
	readonly size: number;
	readonly colour: string;
	readonly left: number;
	readonly baseline: number;
	/** How far the pen moves on for each of its UTF-16 units, or undefined for the widths of the font. */
	readonly advances?: readonly number[];
}

/** The characters that only tell how others are drawn or where lines end. */
const UNSEEN = /^[\p{Cc}\p{Cf}\p{Zl}\p{Zp}]$/u;

/** How far a character may stand from its place before the pen is moved, in thousandths of its size. */
const NEAR = 0.5;

/** Characters of one font that follow each other, as a TJ operator writes them. */
interface Run {
	readonly font: PDFRef;
	readonly left: number;
	readonly parts: string[];
	/** Where the pen is after them. */
	pen: number;
}

/** The width of a text on one line. */
export function textWidth(text: string, face: FontFace, size: number): number {
	return [...text].reduce((total, character) => total + advanceIn(face, character) * size, 0);
}

/** Draws text at the places that its layout gives its characters. */
class TextWriter {
	private readonly canvas: Canvas;
	private readonly fonts: PdfFonts;
	private readonly drawn: PlainText;
	private run: Run | undefined;

	constructor(canvas: Canvas, fonts: PdfFonts, drawn: PlainText) {
		this.canvas = canvas;
		this.fonts = fonts;
		this.drawn = drawn;
	}

	write(): void {
		const { text, face, size, advances, colour } = this.drawn;
		let { left } = this.drawn;
		let at = 0;
		this.canvas.push(setFillingRgbColor(...rgbOf(colour)));
		for (const character of text) {
			const advance = advances?.[at] ?? advanceIn(face, character) * size;
			if (!UNSEEN.test(character)) this.add(character, left, advance);
			left += advance;
			at += character.length;
		}
		this.flush();
	}

	private add(character: string, left: number, advance: number): void {
		const { face, size } = this.drawn;
		const glyph = this.fonts.glyph(face, character);
		if (glyph === undefined) {
			this.flush();
			this.missing(character, left, advance);
			return;
		}
		if (this.run?.font !== glyph.font) this.flush();
		const run = this.run ?? { font: glyph.font, left, parts: [], pen: left };
		const gap = ((left - run.pen) / size) * 1000;
		if (Math.abs(gap) > NEAR) {
			run.parts.push((-gap).toFixed(2));
			run.pen = left;
		}
		run.parts.push(`<${glyph.code}>`);
		run.pen += glyph.advance * size;
		this.run = run;
	}

	/** Draws a box for a character that no font holds, whose text is kept. */
	private missing(character: string, left: number, advance: number): void {
		if (advance <= 0 || character.trim() === "") return;
		const { size, baseline, colour } = this.drawn;
		const text = PDFHexString.fromText(character).toString();
		const start = [PDFName.of("Span"), `<</ActualText ${text}>>`];
		const [inset, height] = [size * 0.08, size * 0.7];
		const [right, top] = [left + Math.max(inset, advance - inset), baseline - height];
		const box = `M${left + inset} ${top}L${right} ${top}L${right} ${baseline}L${left + inset} ${baseline}Z`;
		const outline = { paint: { hex: colour }, width: size * 0.05 };
		const operator = PDFOperator.of(PDFOperatorNames.BeginMarkedContentSequence, start);
		this.canvas.marked(operator, () => this.canvas.path(box, undefined, outline));
	}

	private flush(): void {
		const { run } = this;
		this.run = undefined;
		if (run === undefined) return;
		const { size, baseline } = this.drawn;
		this.canvas.push(
			beginText(),
			setFontAndSize(this.canvas.nameOf("Font", run.font), size),
			setTextMatrix(1, 0, 0, -1, run.left, baseline),
			PDFOperator.of(PDFOperatorNames.ShowTextAdjusted, [`[${run.parts.join("")}]`]),
			endText(),
		);
	}
}

export function drawText(canvas: Canvas, fonts: PdfFonts, text: PlainText): void {
	new TextWriter(canvas, fonts, text).write();
}
