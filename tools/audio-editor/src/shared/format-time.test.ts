import { describe, expect, it } from "vitest";
import { formatTime } from "./format-time.ts";

describe("formatTime", () => {
	it("writes hours, minutes, seconds and milliseconds", () => {
		expect(formatTime(0.25)).toBe("00:00:00.250");
		expect(formatTime(3723.5)).toBe("01:02:03.500");
	});

	it("rounds to the millisecond, carrying into the seconds", () => {
		expect(formatTime(59.9996)).toBe("00:01:00.000");
	});
});
