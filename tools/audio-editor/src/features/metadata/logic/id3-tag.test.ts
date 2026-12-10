import { expect, test } from "vitest";
import { id3Tag } from "./id3-tag.ts";

test("an ID3v2.4 tag holds a UTF-8 text frame per tag, a comment and user text frames", () => {
	const tag = id3Tag([
		["ARTIST", "Él"],
		["COMMENTS", "Hi"],
		["MOOD", "calm"],
		["GENRE", ""],
	]);
	const text = new TextDecoder().decode(tag);
	expect(text.startsWith("ID3\x04\0\0")).toBe(true);
	expect(text).toContain("TPE1\0\0\0\x04\0\0\x03Él");
	expect(text).toContain("COMM\0\0\0\x07\0\0\x03eng\0Hi");
	expect(text).toContain("TXXX\0\0\0\x0a\0\0\x03MOOD\0calm");
	expect(text).not.toContain("TCON");
	expect(tag[9]).toBe(tag.length - 10);
});

test("no tags with values give no tag", () => {
	expect(id3Tag([["ARTIST", ""]])).toHaveLength(0);
});
