import { expect, test } from "vitest";
import { tagFlac } from "./tag-flac.ts";

/** fLaC, a last STREAMINFO block of 34 bytes, then a frame's first bytes. */
const flac = Uint8Array.of(
	0x66,
	0x4c,
	0x61,
	0x43,
	0x80,
	0,
	0,
	34,
	...new Array(34).fill(9),
	0xff,
	0xf8,
);

test("the comment block follows STREAMINFO as the last block, before the frames", () => {
	const tagged = tagFlac(flac, ["ARTIST=A"]);
	const view = new DataView(tagged.buffer);
	expect(tagged[4]).toBe(0);
	expect(view.getUint32(42)).toBe(0x84000000 + 41);
	expect(new TextDecoder().decode(tagged.subarray(46, 87))).toContain("ARTIST=A");
	expect([...tagged.subarray(-2)]).toEqual([0xff, 0xf8]);
	expect(tagFlac(tagged, ["ARTIST=B"]).length).toBe(tagged.length);
});
