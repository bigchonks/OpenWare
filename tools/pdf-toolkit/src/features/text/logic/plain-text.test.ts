import { describe, expect, it } from "vitest";
import { plainText } from "./plain-text.ts";

describe("plainText", () => {
	it("returns the text of UTF-8 bytes", () => {
		expect(plainText(new TextEncoder().encode("Hello\nworld"))).toBe("Hello\nworld");
	});

	it("rejects binary data", () => {
		expect(
			plainText(new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0])),
		).toBeNull();
	});
});
