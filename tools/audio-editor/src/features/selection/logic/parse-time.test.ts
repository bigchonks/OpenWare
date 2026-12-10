import { describe, expect, it } from "vitest";
import { parseTime } from "./parse-time.ts";

describe("parseTime", () => {
	it("reads a number of seconds", () => {
		expect(parseTime("0.2")).toBe(0.2);
		expect(parseTime(" 3 ")).toBe(3);
	});

	it("reads hh:mm:ss.mmm and mm:ss", () => {
		expect(parseTime("01:02:03.500")).toBe(3723.5);
		expect(parseTime("1:30")).toBe(90);
	});

	it("rejects what is not a time", () => {
		expect(parseTime("")).toBeUndefined();
		expect(parseTime("-1")).toBeUndefined();
		expect(parseTime("a:00")).toBeUndefined();
	});
});
