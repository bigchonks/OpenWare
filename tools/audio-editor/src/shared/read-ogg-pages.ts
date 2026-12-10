import type { PageHeader } from "./ogg-page.ts";

/** An Ogg page as oggPage writes it: its header, the pieces of packets it holds, and whether the last goes on in the next page. */
export interface OggPage {
	header: PageHeader;
	pieces: Uint8Array[];
	continues: boolean;
}

/** "OggS", which starts every page. */
const CAPTURE = 0x4f676753;

/** The pieces of packets a page's body holds, split after each lacing value under 255. */
function piecesOf(lacing: Uint8Array, body: Uint8Array): Omit<OggPage, "header"> {
	const pieces: Uint8Array[] = [];
	let start = 0;
	let end = 0;
	for (const value of lacing) {
		end += value;
		if (value < 255) {
			pieces.push(body.subarray(start, end));
			start = end;
		}
	}
	const continues = lacing.at(-1) === 255;
	if (continues) pieces.push(body.subarray(start, end));
	return { pieces, continues };
}

/** The page at byte `at`, and where the next one starts. */
function pageAt(bytes: Uint8Array, at: number): { page: OggPage; next: number } {
	const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
	if (view.getUint32(at) !== CAPTURE) throw new Error("The file is not an Ogg stream.");
	const lacing = bytes.subarray(at + 27, at + 27 + view.getUint8(at + 26));
	const bodyAt = at + 27 + lacing.length;
	const next = bodyAt + lacing.reduce((sum, value) => sum + value, 0);
	const header = {
		granule: view.getInt32(at + 10, true) * 2 ** 32 + view.getUint32(at + 6, true),
		sequence: view.getUint32(at + 18, true),
		flags: view.getUint8(at + 5),
		serial: view.getUint32(at + 14, true),
	};
	return { page: { header, ...piecesOf(lacing, bytes.subarray(bodyAt, next)) }, next };
}

/** The pages of an Ogg stream in order; throws when the bytes are not one. */
export function readOggPages(bytes: Uint8Array): OggPage[] {
	const pages: OggPage[] = [];
	for (let at = 0; at + 27 <= bytes.length; ) {
		const { page, next } = pageAt(bytes, at);
		pages.push(page);
		at = next;
	}
	return pages;
}
