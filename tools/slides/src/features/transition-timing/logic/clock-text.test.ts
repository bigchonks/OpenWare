// @vitest-environment node
import { expect, it } from "vitest";
import { clockSeconds } from "./clock-seconds.ts";
import { clockText } from "./clock-text.ts";

it("writes a time as minutes and seconds, and reads it back", () => {
	const times = { "00:00.00": 0, "00:03.50": 3.5, "01:00.00": 59.999, "1439:59.00": 86_399 };
	for (const [text, seconds] of Object.entries(times)) {
		expect(clockText(seconds)).toBe(text);
		expect(clockSeconds(text)).toBeCloseTo(seconds, 1);
	}
});

it("reads what a person types in short, and nothing else", () => {
	expect(clockSeconds(" 62,5 ")).toBe(62.5);
	expect(clockSeconds("1:2")).toBe(62);
	for (const wrong of ["", "-1", "1:2:3", "soon", "1e9"])
		expect(clockSeconds(wrong)).toBeUndefined();
});
