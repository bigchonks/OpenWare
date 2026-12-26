import { type FontFamily, type FontStyle, isFontFamily, loadFont } from "@openware/typesetting";
import fontkit, { type Font, type Glyph } from "@pdf-lib/fontkit";
import { createSignal } from "solid-js";

/** A glyph of a text that is shaped as a whole. */
export interface ShapedGlyph {
	readonly whole: string;
	/** The tags of the OpenType features that shape the text. */
	readonly features: string;
	/** Its place among the glyphs of the text. */
	readonly at: number;
	/** The width that the font gives it, without kerning, in ems. */
	readonly width: number;
}

/** Characters that are drawn as one, such as the letters of a ligature, or one alone. */
export interface Cluster {
	readonly text: string;
	/** How far the pen moves on after it, in ems. */
	readonly advance: number;
	/** What draws it where the features of its font shape it with the characters beside it. */
	readonly shaped?: ShapedGlyph;
}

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
	/** The height of its capital letters. */
	readonly capHeight: number;
	/** The width of a character, or undefined when the font does not hold it. */
	advance(codePoint: number): number | undefined;
	/** The clusters of a text whose characters it all holds, with some OpenType features on. Undefined where it does not tell which glyph draws which characters. */
	shape(text: string, features: string): readonly Cluster[] | undefined;
	/** The features that it has shaped any text with. */
	readonly shapings: ReadonlySet<string>;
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

/** The height in ems of capital letters in most fonts. */
const USUAL_CAP_HEIGHT = 0.7;

/** What text is measured with until its font is loaded, or for good when it cannot be. */
function standIn(family: FontFamily, bold: boolean, italic: boolean): FontFace {
	const metrics = {
		ascent: 0.97,
		descent: 0.24,
		gap: 0,
		capHeight: USUAL_CAP_HEIGHT,
		bytes: undefined,
	};
	return {
		...{ family, bold, italic, ...metrics },
		advance: () => UNKNOWN_WIDTH,
		shape: () => undefined,
		shapings: new Set(),
	};
}

/** The features that a font is shaped with unless they are switched off. */
const USUAL_FEATURES = ["calt", "clig", "liga", "rclt", "curs", "kern"];
/** The most texts of a font whose shapes are kept. */
const MOST_SHAPES = 20_000;

/** The switches that turn some features on, by their tags, and the usual ones off without them. */
export function featureSwitches(features: string): Record<string, boolean> {
	const off = USUAL_FEATURES.map((tag) => [tag, false] as const);
	const on = features.split(" ").map((tag) => [tag, true] as const);
	return Object.fromEntries([...off, ...on]);
}

/** The characters of a text that each glyph stands for, or undefined where glyphs stand for others or in another order. */
function charactersOf(glyphs: readonly Glyph[], whole: string): string[] | undefined {
	const characters = [...whole];
	const texts: string[] = [];
	for (const { codePoints } of glyphs) {
		const text = characters.splice(0, codePoints.length);
		if (codePoints.some((codePoint, at) => text[at]?.codePointAt(0) !== codePoint))
			return undefined;
		texts.push(text.join(""));
	}
	return characters.length === 0 ? texts : undefined;
}

function shapeText(font: Font, whole: string, features: string): Cluster[] | undefined {
	const { glyphs, positions } = font.layout(whole, featureSwitches(features));
	const texts = charactersOf(glyphs, whole);
	return texts?.map((text, at) => {
		const width = (glyphs[at]?.advanceWidth ?? 0) / font.unitsPerEm;
		const advance = (positions[at]?.xAdvance ?? 0) / font.unitsPerEm;
		return { text, advance, shaped: { whole, features, at, width } };
	});
}

/** Shapes texts in a font, and remembers how. */
function shaperOf(font: Font): Pick<FontFace, "shape" | "shapings"> {
	const shapes = new Map<string, Cluster[] | undefined>();
	const shapings = new Set<string>();
	const shape: FontFace["shape"] = (text, features) => {
		const key = `${features}\n${text}`;
		if (shapes.has(key)) return shapes.get(key);
		if (shapes.size >= MOST_SHAPES) shapes.clear();
		const clusters = shapeText(font, text, features);
		shapings.add(features);
		shapes.set(key, clusters);
		return clusters;
	};
	return { shape, shapings };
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
		capHeight: font.capHeight > 0 ? font.capHeight / font.unitsPerEm : USUAL_CAP_HEIGHT,
		advance(codePoint) {
			if (!advances.has(codePoint)) advances.set(codePoint, measure(codePoint));
			return advances.get(codePoint);
		},
		...shaperOf(font),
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

/** The characters that take no room: they only tell where a line may end, or how those beside them join. */
const TAKES_NO_ROOM = /^\p{Default_Ignorable_Code_Point}$/u;
const CONTROL = /^\p{Cc}$/u;

interface ShapedPart {
	text: string;
	/** Whether the font holds its characters, and so shapes them. */
	readonly isHeld: boolean;
}

/** The parts of a text that a font shapes, and each character between them that it does not hold or that is not drawn. */
function shapedParts(text: string, face: FontFace): ShapedPart[] {
	const parts: ShapedPart[] = [];
	for (const character of text) {
		const isUnseen = TAKES_NO_ROOM.test(character) || CONTROL.test(character);
		const isHeld = !isUnseen && face.advance(character.codePointAt(0) ?? 0) !== undefined;
		const last = parts.at(-1);
		if (isHeld && last?.isHeld) last.text += character;
		else parts.push({ text: character, isHeld });
	}
	return parts;
}

/** The characters of a text, each drawn alone. */
function singleClusters(text: string, face: FontFace): Cluster[] {
	return [...text].map((character) => ({
		text: character,
		advance: TAKES_NO_ROOM.test(character) ? 0 : advanceIn(face, character),
	}));
}

/** The clusters that a text is drawn as in a font, with some OpenType features or with none. */
export function clustersOf(text: string, face: FontFace, features = ""): readonly Cluster[] {
	if (features === "") return singleClusters(text, face);
	return shapedParts(text, face).flatMap(({ text: part, isHeld }) => {
		const shaped = isHeld ? face.shape(part, features) : undefined;
		return shaped ?? singleClusters(part, face);
	});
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
