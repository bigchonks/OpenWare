import { describe, expect, it } from "vitest";
import { zoomAbout } from "./zoom-about.ts";

describe("zoomAbout", () => {
	it("keeps the time at the same place across the view", () => {
		expect(zoomAbout({ start: 0, end: 3 }, 1.5, 2)).toEqual({ start: 0.75, end: 2.25 });
		expect(zoomAbout({ start: 1, end: 2 }, 1.25, 0.5)).toEqual({ start: 0.75, end: 2.75 });
	});

	it("starts the view no earlier than 0 s, keeping its length", () => {
		expect(zoomAbout({ start: 0, end: 0.25 }, 0.125, 0.5)).toEqual({ start: 0, end: 0.5 });
	});
});
