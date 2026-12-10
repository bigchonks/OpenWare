import { expect, test } from "vitest";
import { tagWav } from "./tag-wav.ts";

const wav = Uint8Array.of(0x52, 0x49, 0x46, 0x46, 4, 0, 0, 0, 0x57, 0x41, 0x56, 0x45);

test("a LIST INFO chunk of the tags WAV holds goes at the end, and the RIFF size grows", () => {
	const tagged = tagWav(wav, [
		["ARTIST", "Ab"],
		["MOOD", "calm"],
	]);
	expect(new TextDecoder().decode(tagged.subarray(12))).toBe(
		"LIST\x10\0\0\0INFOIART\x03\0\0\0Ab\0\0",
	);
	expect(new DataView(tagged.buffer).getUint32(4, true)).toBe(tagged.length - 8);
	expect(tagWav(wav, [["MOOD", "calm"]])).toBe(wav);
});
