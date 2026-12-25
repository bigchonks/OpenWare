/** Where a table of a font file starts, how long it is, and where the file says so. */
interface FontTable {
	readonly entry: number;
	readonly offset: number;
	readonly length: number;
}

/** The sizes of a TrueType file's header and of the entry it has for each table. */
const HEADER_SIZE = 12;
const ENTRY_SIZE = 16;
/** Where an entry says where its table starts and how long it is. */
const ENTRY_OFFSET = 8;
const ENTRY_LENGTH = 12;
/** Where the head table says whether the places of glyphs are long numbers. */
const LONG_PLACES = 50;

function viewOf(bytes: Uint8Array): DataView {
	return new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
}

function fontTables(bytes: Uint8Array): Map<string, FontTable> {
	const view = viewOf(bytes);
	const entries = Array.from(
		{ length: view.getUint16(4) },
		(_, index) => HEADER_SIZE + index * ENTRY_SIZE,
	);
	return new Map(
		entries.map((entry) => [
			new TextDecoder().decode(bytes.subarray(entry, entry + 4)),
			{
				entry,
				offset: view.getUint32(entry + ENTRY_OFFSET),
				length: view.getUint32(entry + ENTRY_LENGTH),
			},
		]),
	);
}

/** Where each glyph starts in the table of glyphs, and where the last one ends. */
function glyphPlaces(view: DataView, loca: FontTable, isLong: boolean): number[] {
	const size = isLong ? 4 : 2;
	return Array.from({ length: loca.length / size }, (_, index) => {
		const place = loca.offset + index * size;
		return isLong ? view.getUint32(place) : view.getUint16(place) * 2;
	});
}

/** The places of glyphs when each starts at an even one. */
function evenPlaces(places: readonly number[]): number[] {
	const even = [0];
	for (const [index, place] of places.slice(1).entries()) {
		const length = place - (places[index] ?? place);
		even.push((even[index] ?? 0) + length + (length % 2));
	}
	return even;
}

/** Says in a font's list of tables where one of them is. */
function moveTable(font: DataView, { entry }: FontTable, offset: number, length: number): void {
	font.setUint32(entry + ENTRY_OFFSET, offset);
	font.setUint32(entry + ENTRY_LENGTH, length);
}

/** The table of glyphs with each glyph moved from its old place to its new one. */
function movedGlyphs(
	glyphs: Uint8Array,
	from: readonly number[],
	to: readonly number[],
): Uint8Array {
	const moved = new Uint8Array(to.at(-1) ?? 0);
	for (const [index, place] of to.slice(0, -1).entries()) {
		moved.set(glyphs.subarray(from[index], from[index + 1]), place);
	}
	return moved;
}

/**
 * A TrueType font whose glyphs all have even lengths. The library that puts fonts into PDFs keeps
 * only the glyphs in use and halves their places, so what follows a glyph of an odd length would
 * be drawn as nothing. A font of another kind stays as it is.
 */
export function withEvenGlyphs(font: Uint8Array): Uint8Array {
	const tables = fontTables(font);
	const [head, loca, glyf] = [tables.get("head"), tables.get("loca"), tables.get("glyf")];
	if (head === undefined || loca === undefined || glyf === undefined) return font;
	const isLong = viewOf(font).getInt16(head.offset + LONG_PLACES) !== 0;
	const places = glyphPlaces(viewOf(font), loca, isLong);
	const even = evenPlaces(places);
	const glyphs = movedGlyphs(font.subarray(glyf.offset, glyf.offset + glyf.length), places, even);
	// The two tables follow the rest of the file, whose old ones nothing reads any more.
	const placesStart = Math.ceil(font.length / 4) * 4;
	const glyphsStart = placesStart + even.length * 4;
	const bytes = new Uint8Array(glyphsStart + glyphs.length);
	bytes.set(font);
	bytes.set(glyphs, glyphsStart);
	const view = viewOf(bytes);
	for (const [index, place] of even.entries()) view.setUint32(placesStart + index * 4, place);
	view.setInt16(head.offset + LONG_PLACES, 1);
	moveTable(view, loca, placesStart, even.length * 4);
	moveTable(view, glyf, glyphsStart, glyphs.length);
	return bytes;
}
