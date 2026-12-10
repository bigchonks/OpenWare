import { joinBytes } from "../../../shared/join-bytes.ts";
import { readOggPages } from "../../../shared/read-ogg-pages.ts";

/** A packet of an Ogg stream, with the granule position of the page it ends on, or -1 when another packet ends there after it. */
export interface OggPacket {
	data: Uint8Array;
	granule: number;
}

/** The granule position of the `i`th packet ending on a page of `ending` of them: the page's for the last, none for the others. */
const granuleOf = (granule: number, i: number, ending: number) => (i === ending - 1 ? granule : -1);

/** The packets of the first logical stream of an Ogg file, in order; pages of other streams are left out. */
export function oggPackets(bytes: Uint8Array): OggPacket[] {
	const pages = readOggPages(bytes);
	const serial = pages[0]?.header.serial;
	const packets: OggPacket[] = [];
	let pending: Uint8Array[] = [];
	for (const page of pages.filter((p) => p.header.serial === serial)) {
		const ending = page.continues ? page.pieces.length - 1 : page.pieces.length;
		page.pieces.forEach((piece, i) => {
			pending.push(piece);
			if (i >= ending) return;
			packets.push({
				data: joinBytes(pending),
				granule: granuleOf(page.header.granule, i, ending),
			});
			pending = [];
		});
	}
	return packets;
}
