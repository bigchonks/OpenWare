/** Where the tables of a TrueType font are listed, and the size of each entry. */
const LIST = 12;
const ENTRY = 16;

/** Where the head table tells whether the places of the glyphs are 16 or 32 bits long. */
const PLACE_FORMAT = 50;

/** A table of a font: the place of its entry in the list, and its bytes. */
interface FontTable {
	readonly entry: number;
	readonly bytes: Uint8Array;
}

function viewOf({ buffer, byteOffset, byteLength }: Uint8Array): DataView {
	return new DataView(buffer, byteOffset, byteLength);
}

/** The next multiple of 4, at which tables and glyphs start. */
function aligned(length: number): number {
	return Math.ceil(length / 4) * 4;
}

function tablesOf(font: Uint8Array): Map<string, FontTable> {
	const view = viewOf(font);
	const names = new TextDecoder("latin1");
	const entries = Array.from({ length: view.getUint16(4) }, (_, at) => LIST + ENTRY * at);
	return new Map(
		entries.map((entry) => {
			const start = view.getUint32(entry + 8);
			const bytes = font.subarray(start, start + view.getUint32(entry + 12));
			return [names.decode(font.subarray(entry, entry + 4)), { entry, bytes }];
		}),
	);
}

/** Moves each glyph to a multiple of 4, and lists their places in 32 bits. */
function alignGlyphs(glyphs: Uint8Array, places: readonly number[]) {
	const starts = [0];
	for (const [at, place] of places.slice(1).entries()) {
		starts.push((starts[at] ?? 0) + aligned(place - (places[at] ?? 0)));
	}
	const moved = new Uint8Array(starts.at(-1) ?? 0);
	const listed = new Uint8Array(4 * starts.length);
	const list = viewOf(listed);
	for (const [at, start] of starts.entries()) {
		list.setUint32(4 * at, start);
		moved.set(glyphs.subarray(places[at], places[at + 1] ?? places[at]), start);
	}
	return { glyf: moved, loca: listed };
}

/** The font with other bytes in some of its tables. */
function withTables(
	font: Uint8Array,
	tables: ReadonlyMap<string, FontTable>,
	changed: Readonly<Record<string, Uint8Array>>,
): Uint8Array<ArrayBuffer> {
	const parts = [...tables].map(([name, { entry, bytes }]) => ({
		entry,
		bytes: changed[name] ?? bytes,
	}));
	const start = LIST + ENTRY * parts.length;
	const size = parts.reduce((total, { bytes }) => total + aligned(bytes.length), start);
	const made = new Uint8Array(size);
	const view = viewOf(made);
	made.set(font.subarray(0, start));
	let at = start;
	for (const { entry, bytes } of parts) {
		view.setUint32(entry + 8, at);
		view.setUint32(entry + 12, bytes.length);
		made.set(bytes, at);
		at += aligned(bytes.length);
	}
	return made;
}

/**
 * A TrueType font whose glyphs all start at even places. The library that takes the characters of
 * a text out of a font halves the places it writes, and so draws those after an odd one wrongly.
 */
export function evenGlyphs(font: Uint8Array<ArrayBuffer>): Uint8Array<ArrayBuffer> {
	if (font.length < LIST) return font;
	const tables = tablesOf(font);
	const [glyf, loca, head] = ["glyf", "loca", "head"].map((name) => tables.get(name)?.bytes);
	if (glyf === undefined || loca === undefined || head === undefined) return font;
	if (viewOf(head).getInt16(PLACE_FORMAT) === 0) return font;
	const view = viewOf(loca);
	const places = Array.from({ length: loca.length / 4 }, (_, at) => view.getUint32(4 * at));
	if (places.every((place) => place % 2 === 0)) return font;
	return withTables(font, tables, alignGlyphs(glyf, places));
}
