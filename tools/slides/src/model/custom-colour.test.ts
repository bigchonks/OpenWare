// @vitest-environment node
import { expect, it } from "vitest";
import { customColour, withNumber } from "./custom-colour.ts";

it("keeps the numbers of both colour models in step", () => {
	const red = customColour("#ff0000");
	expect(red).toEqual({ hex: "#FF0000", RGB: [255, 0, 0], HSL: [0, 255, 128] });
	expect(withNumber(red, { model: "RGB", part: 1 }, 255).hex).toBe("#FFFF00");
	expect(withNumber(red, { model: "HSL", part: 2 }, 255).hex).toBe("#FFFFFF");
});

it("keeps the hue typed for a colour that shows none", () => {
	const grey = withNumber(customColour("#808080"), { model: "HSL", part: 0 }, 85);
	expect(grey.HSL[0]).toBe(85);
	expect(withNumber(grey, { model: "HSL", part: 1 }, 255).RGB).toEqual([1, 255, 1]);
});
