import { expect, test } from "vitest";
import { TILE_INK, TILE_PALETTE } from "./tile-palette.ts";

function luminance(hex: string): number {
	const [r = 0, g = 0, b = 0] = [1, 3, 5].map((start) => {
		const channel = Number.parseInt(hex.slice(start, start + 2), 16) / 255;
		return channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4;
	});
	return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

test("there are eight distinct hue families", () => {
	expect(new Set(TILE_PALETTE.map((tile) => tile.hue)).size).toBe(8);
});

test.each(TILE_PALETTE)("$hue tile letters reach 4.5:1 on the tile", (tile) => {
	for (const colour of [tile.background, tile.letters, tile.border]) {
		expect(colour).toMatch(/^#[0-9a-f]{6}$/);
	}
	const ratio = (luminance(tile.letters) + 0.05) / (luminance(TILE_INK) + 0.05);
	expect(ratio).toBeGreaterThanOrEqual(4.5);
});
