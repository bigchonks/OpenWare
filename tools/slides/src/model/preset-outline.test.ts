// @vitest-environment node
import { describe, expect, it } from "vitest";
import { pathData } from "./outline-path.ts";
import { presetOutline } from "./preset-outline.ts";
import { GALLERY, galleryShape } from "./shape-gallery.ts";

const outline = (preset: string, adjustments = {}, width = 200, height = 100) =>
	presetOutline({ preset, adjustments, width, height });

describe("presetOutline", () => {
	it("draws every shape of the gallery with finite points, also in a flat frame", () => {
		const ids = GALLERY.flatMap(({ shapes }) => shapes);
		for (const id of ids) {
			const { preset } = galleryShape(id);
			for (const height of [100, 0]) {
				const data = outline(preset, {}, 200, height).map((part) => pathData(part.path));
				expect(data.length, id).toBeGreaterThan(0);
				expect(data.join(""), id).not.toMatch(/NaN|Infinity/);
			}
		}
	});

	it("draws a preset it does not know as a rectangle", () => {
		expect(outline("no-such-shape")).toEqual(outline("rect"));
	});
});
