import { describe, expect, it } from "vitest";
import { wrapLines } from "./wrap-lines.ts";

describe("wrapLines", () => {
	it("keeps line breaks and wraps long lines between words", () => {
		const fits = (line: string) => line.length <= 9;
		expect(wrapLines("one two three\n\nfour\n", fits)).toEqual(["one two", "three", "", "four"]);
	});
});
