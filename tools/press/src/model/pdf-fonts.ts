import fontkit from "@pdf-lib/fontkit";
import { CustomFontSubsetEmbedder, type PDFDocument, type PDFRef } from "pdf-lib";
import { evenGlyphs } from "./even-glyphs.ts";
import {
	type FontFace,
	faceHolding,
	featureSwitches,
	loadedFonts,
	type ShapedGlyph,
} from "./fonts.ts";

interface PdfFont {
	readonly embedder: CustomFontSubsetEmbedder;
	readonly ref: PDFRef;
	/** The code of each glyph of the texts drawn so far, in hex. */
	readonly codes: Map<string, readonly string[]>;
}

/** How many hex digits the code of a glyph has. */
const CODE = /.{4}/g;

/** A character as a font of the PDF draws it. */
export interface Glyph {
	readonly font: PDFRef;
	/** Its code in that font, in hex. */
	readonly code: string;
	/** Its width in ems. */
	readonly advance: number;
}

/** The fonts of a PDF, each with only the characters that its text holds. */
export class PdfFonts {
	private readonly pdf: PDFDocument;
	/** The fonts, each once for all the features that shape some of its text. */
	private readonly fonts: ReadonlyMap<FontFace, ReadonlyMap<string, PdfFont>>;

	private constructor(pdf: PDFDocument, fonts: PdfFonts["fonts"]) {
		this.pdf = pdf;
		this.fonts = fonts;
	}

	/** Reads the fonts loaded so far, for text that was laid out with them. */
	static async read(pdf: PDFDocument): Promise<PdfFonts> {
		const fonts = new Map<FontFace, Map<string, PdfFont>>();
		for (const face of loadedFonts()) {
			if (face.bytes === undefined) continue;
			const bytes = evenGlyphs(face.bytes);
			const shaping = new Map<string, PdfFont>();
			for (const features of ["", ...face.shapings]) {
				const switches = features === "" ? undefined : featureSwitches(features);
				const embedder = await CustomFontSubsetEmbedder.for(fontkit, bytes, undefined, switches);
				shaping.set(features, { embedder, ref: pdf.context.nextRef(), codes: new Map() });
			}
			fonts.set(face, shaping);
		}
		return new PdfFonts(pdf, fonts);
	}

	/** A character of text in a font, or undefined for one that no font holds. */
	glyph(face: FontFace, character: string): Glyph | undefined {
		const holder = faceHolding(face, character);
		const font = holder && this.fonts.get(holder)?.get("");
		const advance = holder?.advance(character.codePointAt(0) ?? 0);
		if (font === undefined || advance === undefined) return undefined;
		return { font: font.ref, code: codesOf(font, character).join(""), advance };
	}

	/** A glyph of a text that the features of a font shape. */
	shaped(face: FontFace, { whole, features, at, width }: ShapedGlyph): Glyph | undefined {
		const font = this.fonts.get(face)?.get(features);
		if (font === undefined) return undefined;
		const code = codesOf(font, whole)[at];
		return code === undefined ? undefined : { font: font.ref, code, advance: width };
	}

	/** Writes the fonts that text was drawn with to the PDF. */
	async finish(): Promise<void> {
		const used = [...this.fonts.values()].flatMap((shaping) => [...shaping.values()]);
		for (const { embedder, ref, codes } of used) {
			if (codes.size > 0) await embedder.embedIntoContext(this.pdf.context, ref);
		}
	}
}

/** The codes of the glyphs that draw a text in a font. */
function codesOf({ embedder, codes }: PdfFont, text: string): readonly string[] {
	const known = codes.get(text) ?? embedder.encodeText(text).asString().match(CODE) ?? [];
	codes.set(text, known);
	return known;
}
