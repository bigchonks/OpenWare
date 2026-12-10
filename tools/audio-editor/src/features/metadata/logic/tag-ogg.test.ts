import { expect, test } from "vitest";
import { joinBytes } from "../../../shared/join-bytes.ts";
import { oggPage } from "../../../shared/ogg-page.ts";
import { readOggPages } from "../../../shared/read-ogg-pages.ts";
import { tagOgg } from "./tag-ogg.ts";

const text = (value: string) => new TextEncoder().encode(value);
const serial = 7;
const page = (packets: Uint8Array[], sequence: number, granule = 0) =>
	oggPage(packets, { granule, sequence, flags: sequence === 0 ? 2 : 0, serial });

/** An Opus stream: OpusHead, OpusTags naming vendor v and no comments, then two audio pages. */
const opus = joinBytes([
	page([text("OpusHead")], 0),
	page([text("OpusTags\x01\0\0\0v\0\0\0\0")], 1),
	page([new Uint8Array(300).fill(1)], 2, 960),
	page([new Uint8Array(10).fill(2)], 3, 1920),
]);

test("the comments replace the OpusTags comments, keeping the vendor and the audio pages", () => {
	const pages = readOggPages(tagOgg(opus, ["ARTIST=Openware"]));
	const tags = new TextDecoder().decode(pages[1]?.pieces[0]);
	expect(tags).toBe("OpusTags\x01\0\0\0v\x01\0\0\0\x0f\0\0\0ARTIST=Openware");
	expect(pages.map(({ header }) => [header.sequence, header.granule])).toEqual([
		[0, 0],
		[1, 0],
		[2, 960],
		[3, 1920],
	]);
	expect(pages[2]?.pieces[0]).toEqual(new Uint8Array(300).fill(1));
});

test("comments too long for one page go on over more, and the pages after are renumbered", () => {
	const pages = readOggPages(tagOgg(opus, [`COMMENT=${"x".repeat(70000)}`]));
	expect(pages.map(({ header, continues }) => [header.sequence, header.flags, continues])).toEqual([
		[0, 2, false],
		[1, 0, true],
		[2, 1, false],
		[3, 0, false],
		[4, 0, false],
	]);
	expect(pages[1]?.header.granule).toBe(-1);
});

test("a stream that is neither Opus nor Vorbis is left as it was", () => {
	const other = page([text("Speex   ")], 0);
	expect(tagOgg(other, ["ARTIST=Openware"])).toBe(other);
});
