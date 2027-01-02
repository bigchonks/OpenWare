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
import { advanceIn, clustersOf, type FontFace, type ShapedGlyph } from "./fonts.ts";
import type { Canvas, LineLook } from "./pdf-canvas.ts";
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
	/** The tags of the OpenType features that shape it, or none. */
	readonly features?: string;
	/** The width of its characters in per cent of the font's, 100 where it is left out. */
	readonly scale?: number;
	/** Whether its first character is at its right edge. */
	readonly isRightToLeft?: boolean;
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

/** A character of a text at its place on the baseline, or several that are drawn as one, such as a ligature. */
export interface PlacedCharacter {
	readonly character: string;
	readonly left: number;
	/** How far the pen moves on after it. */
	readonly advance: number;
	/** What draws it where OpenType features shape the text. */
	readonly shaped: ShapedGlyph | undefined;
}

/** The size of a text across its line, where its characters are wider or narrower than the font's. */
function sizeAcross({ size, scale = 100 }: PlainText): number {
	return (size * scale) / 100;
}

/** The characters that turn round in text that runs from right to left, as what each opens or closes does. */
const TURNED = new Map(
	["()", "[]", "{}", "<>", "«»", "‹›"].flatMap(([open = "", close = ""]) => [
		[open, close],
		[close, open],
	]),
);

/** Text from right to left as if it ran from left to right, its characters in the order that they stand in. */
function turnedText(drawn: PlainText): PlainText {
	const characters = [...drawn.text];
	const turned = characters.map((each) => TURNED.get(each) ?? each).reverse();
	const { advances } = drawn;
	if (advances === undefined) return { ...drawn, text: turned.join("") };
	let at = 0;
	const widths = characters.map((each) => {
		const own = advances.slice(at, at + each.length);
		at += each.length;
		return own;
	});
	return { ...drawn, text: turned.join(""), advances: widths.reverse().flat() };
}

/** The characters of a text that are drawn, each at the place that its layout gives it. */
export function placedCharacters(text: PlainText): PlacedCharacter[] {
	const drawn = text.isRightToLeft ? turnedText(text) : text;
	const { face, advances } = drawn;
	const placed: PlacedCharacter[] = [];
	let { left } = drawn;
	let at = 0;
	for (const { text: character, advance: width, shaped } of clustersOf(
		drawn.text,
		face,
		drawn.features,
	)) {
		const end = at + character.length;
		const given = advances?.slice(at, end).reduce((total, each) => total + each, 0);
		const advance = given ?? width * sizeAcross(drawn);
		if (!UNSEEN.test(character)) placed.push({ character, left, advance, shaped });
		left += advance;
		at = end;
	}
	return placed;
}

/** The box that stands for a character that no font holds, or undefined for one that leaves only room. */
export function missingBox(
	{ size, baseline, colour }: Pick<PlainText, "size" | "baseline" | "colour">,
	{ character, left, advance }: PlacedCharacter,
): { readonly path: string; readonly outline: LineLook } | undefined {
	if (advance <= 0 || character.trim() === "") return undefined;
	const [inset, height] = [size * 0.08, size * 0.7];
	const [right, top] = [left + Math.max(inset, advance - inset), baseline - height];
	const path = `M${left + inset} ${top}L${right} ${top}L${right} ${baseline}L${left + inset} ${baseline}Z`;
	return { path, outline: { paint: { hex: colour }, width: size * 0.05 } };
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
		this.canvas.push(setFillingRgbColor(...rgbOf(this.drawn.colour)));
		for (const placed of placedCharacters(this.drawn)) this.add(placed);
		this.flush();
	}

	private add(placed: PlacedCharacter): void {
		const { character, left, shaped } = placed;
		const { face } = this.drawn;
		const across = sizeAcross(this.drawn);
		const glyph = shaped ? this.fonts.shaped(face, shaped) : this.fonts.glyph(face, character);
		if (glyph === undefined) {
			this.flush();
			this.missing(placed);
			return;
		}
		if (this.run?.font !== glyph.font) this.flush();
		const run = this.run ?? { font: glyph.font, left, parts: [], pen: left };
		const gap = ((left - run.pen) / across) * 1000;
		if (Math.abs(gap) > NEAR) {
			run.parts.push((-gap).toFixed(2));
			run.pen = left;
		}
		run.parts.push(`<${glyph.code}>`);
		run.pen += glyph.advance * across;
		this.run = run;
	}

	/** Draws a box for a character that no font holds, whose text is kept. */
	private missing(placed: PlacedCharacter): void {
		const box = missingBox(this.drawn, placed);
		if (box === undefined) return;
		const text = PDFHexString.fromText(placed.character).toString();
		const start = [PDFName.of("Span"), `<</ActualText ${text}>>`];
		const operator = PDFOperator.of(PDFOperatorNames.BeginMarkedContentSequence, start);
		this.canvas.marked(operator, () => this.canvas.path(box.path, undefined, box.outline));
	}

	private flush(): void {
		const { run } = this;
		this.run = undefined;
		if (run === undefined) return;
		const { size, baseline, scale = 100 } = this.drawn;
		this.canvas.push(
			beginText(),
			setFontAndSize(this.canvas.nameOf("Font", run.font), size),
			setTextMatrix(scale / 100, 0, 0, -1, run.left, baseline),
			PDFOperator.of(PDFOperatorNames.ShowTextAdjusted, [`[${run.parts.join("")}]`]),
			endText(),
		);
	}
}

export function drawText(canvas: Canvas, fonts: PdfFonts, text: PlainText): void {
	new TextWriter(canvas, fonts, text).write();
}
