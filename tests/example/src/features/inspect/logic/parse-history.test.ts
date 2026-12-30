import { describe, expect, it } from "vitest";
import { parseHistory } from "./parse-history.ts";

const encode = (text: string) => new TextEncoder().encode(text).buffer;

describe("parseHistory", () => {
	it("keeps valid entries only", () => {
		const data = encode('[{"name":"a","size":1,"checksum":"x"},{"name":2}]');
		expect(parseHistory(data)).toEqual([{ name: "a", size: 1, checksum: "x" }]);
	});

	it("returns an empty list for missing or malformed data", () => {
		expect(parseHistory(null)).toEqual([]);
		expect(parseHistory(encode("{not json"))).toEqual([]);
		expect(parseHistory(encode('{"a":1}'))).toEqual([]);
	});
});
