import { describe, expect, it } from "vitest";
import { parseHours } from "./releases-panel.tsx";

describe("parseHours", () => {
	it.each([
		["9", [9]],
		["6, 18", [6, 18]],
		["", []],
		["24", null],
		["1.5", null],
		["3, 3", null],
	])("parses %j", (text, hours) => {
		expect(parseHours(text)).toEqual(hours);
	});
});
