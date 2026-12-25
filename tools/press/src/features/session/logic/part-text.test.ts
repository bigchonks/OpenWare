import { expect, test } from "vitest";
import { partText } from "./part-text.ts";

const encoded = (text: string) => new TextEncoder().encode(text);

test("Text comes back with its byte order mark", () => {
	const text = "\uFEFF<a>é</a>";
	expect(partText("word/document.xml", encoded(text))).toBe(text);
});

test("A picture has no text, nor has a part in another encoding", () => {
	expect(partText("word/media/image1.png", encoded("text"))).toBeUndefined();
	expect(partText("custom.xml", Uint8Array.of(0xff, 0xfe, 0x3c, 0))).toBeUndefined();
});
