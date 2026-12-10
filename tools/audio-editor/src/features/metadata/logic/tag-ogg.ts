import { joinBytes } from "../../../shared/join-bytes.ts";
import { oggPage } from "../../../shared/ogg-page.ts";
import { type OggPage, readOggPages } from "../../../shared/read-ogg-pages.ts";
import { commentBlock } from "./comment-block.ts";

/** How a codec starts its first packet and its comment packet, how many header packets it has, and whether the comments end with a framing bit. */
interface Codec {
	identification: string;
	comments: string;
	headers: number;
	framed: boolean;
}

const CODECS: Codec[] = [
	{ identification: "OpusHead", comments: "OpusTags", headers: 2, framed: false },
	{ identification: "\x01vorbis", comments: "\x03vorbis", headers: 3, framed: true },
];
/** The longest packet a page holds whole: 254 full segments and one of 254 bytes. */
const LONGEST_WHOLE = 255 * 254 + 254;
/** The bytes a page holds of a packet that goes on in the next page: 255 full segments. */
const PAGE_PART = 255 * 255;

const startsWith = (bytes: Uint8Array | undefined, text: string) =>
	bytes !== undefined && [...text].every((char, i) => bytes[i] === char.charCodeAt(0));

/** The whole packets the pages hold in order, each with the index of the page it ends on. */
function packetsOf(pages: readonly OggPage[]): { packet: Uint8Array; page: number }[] {
	const packets: { packet: Uint8Array; page: number }[] = [];
	let open: Uint8Array[] = [];
	pages.forEach((page, index) => {
		const whole = page.continues ? page.pieces.length - 1 : page.pieces.length;
		for (const piece of page.pieces.slice(0, whole)) {
			packets.push({ packet: joinBytes([...open, piece]), page: index });
			open = [];
		}
		open.push(...page.pieces.slice(whole));
	});
	return packets;
}

/** The first `count` packets and how many pages hold them; undefined unless the last of them ends its page. */
function headerPackets(pages: readonly OggPage[], count: number) {
	const packets = packetsOf(pages);
	const last = packets[count - 1];
	if (last === undefined || pages[last.page]?.continues || packets[count]?.page === last.page)
		return undefined;
	return { packets: packets.slice(0, count).map(({ packet }) => packet), pages: last.page + 1 };
}

/** The comment packet `old` with `comments` in place of its own, keeping its vendor. */
function commentPacket(old: Uint8Array, codec: Codec, comments: readonly string[]): Uint8Array {
	const prefix = codec.comments.length;
	const view = new DataView(old.buffer, old.byteOffset, old.byteLength);
	const vendor = old.subarray(prefix + 4, prefix + 4 + view.getUint32(prefix, true));
	const framing = codec.framed ? Uint8Array.of(1) : new Uint8Array();
	return joinBytes([old.subarray(0, prefix), commentBlock(vendor, comments), framing]);
}

/** The pages holding `packet` from page `sequence` on, as many as it needs. */
function packetPages(packet: Uint8Array, sequence: number, serial: number): Uint8Array[] {
	const pages: Uint8Array[] = [];
	let rest = packet;
	while (rest.length > LONGEST_WHOLE) {
		const header = {
			granule: -1,
			sequence: sequence + pages.length,
			flags: pages.length ? 1 : 0,
			serial,
		};
		pages.push(oggPage([rest.subarray(0, PAGE_PART)], header, true));
		rest = rest.subarray(PAGE_PART);
	}
	const header = {
		granule: 0,
		sequence: sequence + pages.length,
		flags: pages.length ? 1 : 0,
		serial,
	};
	return [...pages, oggPage([rest], header)];
}

/**
 * The Ogg Opus or Vorbis file with `comments` in its comment header in place of its own; the header
 * packets get pages of their own and the pages after them are renumbered. Any other stream is
 * returned as it was.
 */
export function tagOgg(bytes: Uint8Array, comments: readonly string[]): Uint8Array {
	const pages = readOggPages(bytes);
	const codec = CODECS.find((each) => startsWith(pages[0]?.pieces[0], each.identification));
	const headers = codec && headerPackets(pages, codec.headers);
	if (codec === undefined || headers === undefined) return bytes;
	const [identification = new Uint8Array(), old = new Uint8Array(), ...rest] = headers.packets;
	const serial = pages[0]?.header.serial ?? 0;
	const written = [oggPage([identification], { granule: 0, sequence: 0, flags: 2, serial })];
	for (const packet of [commentPacket(old, codec, comments), ...rest])
		written.push(...packetPages(packet, written.length, serial));
	const shift = written.length - headers.pages;
	const audio = pages
		.slice(headers.pages)
		.map(({ header, pieces, continues }) =>
			oggPage(pieces, { ...header, sequence: header.sequence + shift }, continues),
		);
	return joinBytes([...written, ...audio]);
}
