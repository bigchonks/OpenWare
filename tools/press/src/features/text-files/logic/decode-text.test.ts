import { expect, test } from "vitest";
import { decodeText } from "./decode-text.ts";

const decode = (...bytes: number[]) => decodeText(new Uint8Array(bytes));

test("Reads UTF-8 with and without a byte order mark", () => {
	expect(decode(0xc3, 0xa9)).toBe("é");
	expect(decode(0xef, 0xbb, 0xbf, 0xc3, 0xa9)).toBe("é");
});

test("Reads UTF-16 by its byte order mark", () => {
	expect(decode(0xff, 0xfe, 0xe9, 0x00)).toBe("é");
	expect(decode(0xfe, 0xff, 0x00, 0xe9)).toBe("é");
});

test("Reads what is no UTF-8 as Windows-1252", () => {
	expect(decode(0x80, 0x20, 0xe9)).toBe("€ é");
});
