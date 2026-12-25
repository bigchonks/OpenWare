import { type FontFamily, type FontStyle, isFontFamily, loadFont } from "@openware/typesetting";
import fontkit from "@pdf-lib/fontkit";
import { createSignal } from "solid-js";

/** A font file as text is measured and drawn with it. Lengths are in ems. */
export interface FontFace {
	readonly family: FontFamily;
	readonly bold: boolean;
	readonly italic: boolean;
	/** The file, or undefined while it is not loaded. */
	readonly bytes: Uint8Array<ArrayBuffer> | undefined;
	readonly ascent: number;
	readonly descent: number;
	/** The space its lines leave between them. */
	readonly gap: number;
	/** The width of a character, or undefined when the font does not hold it. */
	advance(codePoint: number): number | undefined;
}

/** The fonts that stand in for others, as the metrics of each pair match. */
const SUBSTITUTES: Readonly<Record<string, FontFamily>> = {
	Calibri: "Carlito",
	Aptos: "Carlito",
	Cambria: "Caladea",
	Arial: "Liberation Sans",
	Helvetica: "Liberation Sans",
	"Times New Roman": "Liberation Serif",
	"Courier New": "Liberation Mono",
	Consolas: "Liberation Mono",
	"Cambria Math": "STIX Two Math",
};

/** The fonts tried in turn for a character that a text's own font does not hold. */
export const FALLBACKS: readonly FontFamily[] = ["Inter", "Liberation Sans", "STIX Two Math"];

/** The width in ems of a character that no font holds, wide for those of East Asian scripts. */
const UNKNOWN_WIDTH = 0.6;
const WIDE = /[\u2E80-\uA4CF\uAC00-\uD7A3\uF900-\uFAFF\uFF00-\uFF60\u{1F000}-\u{3FFFF}]/u;

const faces = new Map<string, FontFace>();
const wanted = new Map<string, readonly [FontFamily, FontStyle]>();

const [version, setVersion] = createSignal(0);

/** Changes each time fonts are loaded, so that what was measured without them is measured again. */
export { version as fontVersion };

/** The fonts loaded so far. */
export function loadedFonts(): FontFace[] {
	return [...faces.values()];
}

/** The font of this app that text in the font `name` is drawn with. */
function familyFor(name: string): FontFamily {
	return isFontFamily(name) ? name : (SUBSTITUTES[name] ?? "Inter");
}

/** What text is measured with until its font is loaded, or for good when it cannot be. */
function standIn(family: FontFamily, bold: boolean, italic: boolean): FontFace {
	const metrics = { ascent: 0.97, descent: 0.24, gap: 0, bytes: undefined };
	return { family, bold, italic, ...metrics, advance: () => UNKNOWN_WIDTH };
}

function readFace(
	bytes: Uint8Array<ArrayBuffer>,
	family: FontFamily,
	{ bold = false, italic = false }: FontStyle,
): FontFace {
	const font = fontkit.create(bytes);
	const advances = new Map<number, number | undefined>();
	const measure = (codePoint: number) =>
		font.hasGlyphForCodePoint(codePoint)
			? font.glyphForCodePoint(codePoint).advanceWidth / font.unitsPerEm
			: undefined;
	return {
		family,
		bold,
		italic,
		bytes,
		ascent: font.ascent / font.unitsPerEm,
		descent: -font.descent / font.unitsPerEm,
		gap: font.lineGap / font.unitsPerEm,
		advance(codePoint) {
			if (!advances.has(codePoint)) advances.set(codePoint, measure(codePoint));
			return advances.get(codePoint);
		},
	};
}

function faceOf(family: FontFamily, bold: boolean, italic: boolean): FontFace {
	const key = `${family} ${bold} ${italic}`;
	const known = faces.get(key);
	if (known !== undefined) return known;
	wanted.set(key, [family, { bold, italic }]);
	return standIn(family, bold, italic);
}

/** The font that text in the font `name` is measured and drawn with. */
export function faceFor(text: { font: string; bold: boolean; italic: boolean }): FontFace {
	return faceOf(familyFor(text.font), text.bold, text.italic);
}

/** The font that a character of text in a font is drawn with: that one, or the first fallback that holds it. */
export function faceHolding(face: FontFace, character: string): FontFace | undefined {
	const codePoint = character.codePointAt(0) ?? 0;
	if (face.advance(codePoint) !== undefined) return face;
	for (const family of FALLBACKS) {
		const other = faceOf(family, false, false);
		if (other.advance(codePoint) !== undefined) return other;
	}
	return undefined;
}

/** The width in ems of a character in a font, or in the first fallback that holds it. */
export function advanceIn(face: FontFace, character: string): number {
	const width = faceHolding(face, character)?.advance(character.codePointAt(0) ?? 0);
	return width ?? (WIDE.test(character) ? 1 : UNKNOWN_WIDTH);
}

/** Loads the fonts that text was measured without. Resolves with whether there were any. */
export async function loadWantedFonts(): Promise<boolean> {
	const missing = [...wanted];
	wanted.clear();
	await Promise.all(
		missing.map(async ([key, [family, style]]) => {
			try {
				faces.set(key, readFace(await loadFont(family, style), family, style));
			} catch {
				faces.set(key, standIn(family, style.bold ?? false, style.italic ?? false));
			}
		}),
	);
	if (missing.length > 0) setVersion((before) => before + 1);
	return missing.length > 0;
}
