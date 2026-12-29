import { expect, test } from "vitest";
import { adjustPixels, changesPixels } from "./adjust-pixels.ts";
import { colourSeen } from "./colour-steps.ts";
import { NO_EFFECTS } from "./image-effects.ts";
import { PLAIN_LOOK } from "./picture-look.ts";

const withEffect = (effect: Partial<typeof NO_EFFECTS>) => ({
	...PLAIN_LOOK,
	effects: { ...NO_EFFECTS, ...effect },
});

test("A plain look changes no pixels", () => {
	expect(changesPixels(PLAIN_LOOK)).toBe(false);
	expect(changesPixels({ ...PLAIN_LOOK, transparency: 50 })).toBe(false);
	expect(colourSeen("#336699", PLAIN_LOOK)).toBe("#336699");
});

test("Effects at their ends give white, black and grey", () => {
	expect(colourSeen("#336699", withEffect({ brightness: 100 }))).toBe("#FFFFFF");
	expect(colourSeen("#336699", withEffect({ brightness: -100 }))).toBe("#000000");
	expect(colourSeen("#336699", withEffect({ contrast: -100 }))).toMatch(/^#(7F|80)(7F|80)(7F|80)$/);
	expect(colourSeen("#336699", withEffect({ saturation: 0 }))).toMatch(/^#(..)\1\1$/);
});

test("A low temperature is cooler and a high one warmer", () => {
	const blueness = (temperature: number) => {
		const seen = colourSeen("#808080", withEffect({ temperature }));
		return Number.parseInt(seen.slice(5), 16) - Number.parseInt(seen.slice(1, 3), 16);
	};
	expect(blueness(4700)).toBeGreaterThan(0);
	expect(blueness(11200)).toBeLessThan(0);
});

test("An image that has its effects already keeps them as they are", () => {
	const look = { ...withEffect({ brightness: 50, sharpness: 50 }), hasEffects: true };
	expect(changesPixels(look)).toBe(false);
});

test("Recolours give shades, and black or white", () => {
	const shades = { kind: "shades", dark: "#000000", light: "#FF0000" } as const;
	expect(colourSeen("#FFFFFF", { ...PLAIN_LOOK, recolour: shades })).toBe("#FF0000");
	const cut = { kind: "black-and-white", from: 0.5 } as const;
	expect(colourSeen("#222222", { ...PLAIN_LOOK, recolour: cut })).toBe("#000000");
	expect(colourSeen("#DDDDDD", { ...PLAIN_LOOK, recolour: cut })).toBe("#FFFFFF");
});

test("The transparent colour goes, and sharpening parts what differs", () => {
	const data = Uint8ClampedArray.of(100, 100, 100, 255, 150, 150, 150, 255);
	const pixels = { width: 2, height: 1, data };
	adjustPixels(pixels, { ...withEffect({ sharpness: 100 }), clearColour: "#646464" });
	expect(data[3]).toBe(0);
	expect(data[7]).toBe(255);
	expect(data[0]).toBeLessThan(100);
	expect(data[4]).toBeGreaterThan(150);
});
