// @vitest-environment node
import { expect, test } from "vitest";
import { partText } from "./part-text.ts";

test("The text of a part keeps its byte order mark", () => {
	const text = "\uFEFF<p:sld>é</p:sld>";
	expect(partText("ppt/slides/slide1.xml", new TextEncoder().encode(text))).toBe(text);
});

test("A picture has no text, nor has a part in another encoding", () => {
	expect(partText("ppt/media/image1.png", new TextEncoder().encode("text"))).toBeUndefined();
	expect(partText("ppt/slide.xml", Uint8Array.of(0xff, 0xfe, 0x3c, 0))).toBeUndefined();
});
