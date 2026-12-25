import fontkit from "@pdf-lib/fontkit";
import { CustomFontSubsetEmbedder, type PDFDocument, type PDFRef } from "pdf-lib";
import { evenGlyphs } from "./even-glyphs.ts";
import { type FontFace, faceHolding, loadedFonts } from "./fonts.ts";

interface PdfFont {
	readonly embedder: CustomFontSubsetEmbedder;
	readonly ref: PDFRef;
	readonly codes: Map<string, string>;
}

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
	private readonly fonts: ReadonlyMap<FontFace, PdfFont>;

	private constructor(pdf: PDFDocument, fonts: ReadonlyMap<FontFace, PdfFont>) {
		this.pdf = pdf;
		this.fonts = fonts;
	}

	/** Reads the fonts loaded so far, for text that was laid out with them. */
	static async read(pdf: PDFDocument): Promise<PdfFonts> {
		const fonts = new Map<FontFace, PdfFont>();
		for (const face of loadedFonts()) {
			if (face.bytes === undefined) continue;
			const embedder = await CustomFontSubsetEmbedder.for(fontkit, evenGlyphs(face.bytes));
			fonts.set(face, { embedder, ref: pdf.context.nextRef(), codes: new Map() });
		}
		return new PdfFonts(pdf, fonts);
	}

	/** A character of text in a font, or undefined for one that no font holds. */
	glyph(face: FontFace, character: string): Glyph | undefined {
		const holder = faceHolding(face, character);
		const font = holder && this.fonts.get(holder);
		const advance = holder?.advance(character.codePointAt(0) ?? 0);
		if (font === undefined || advance === undefined) return undefined;
		const code = font.codes.get(character) ?? font.embedder.encodeText(character).asString();
		font.codes.set(character, code);
		return { font: font.ref, code, advance };
	}

	/** Writes the fonts that text was drawn with to the PDF. */
	async finish(): Promise<void> {
		for (const { embedder, ref, codes } of this.fonts.values()) {
			if (codes.size > 0) await embedder.embedIntoContext(this.pdf.context, ref);
		}
	}
}
