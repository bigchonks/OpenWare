import { expect, it } from "vitest";
import { hexOfParts, partsOf, typedHex } from "./colour-parts.ts";

it("writes a colour in each model and reads it back", () => {
	expect(partsOf("#FF8000", "RGB").parts).toEqual([255, 128, 0]);
	expect(partsOf("#FF0000", "HSL").parts).toEqual([0, 255, 128]);
	expect(hexOfParts({ model: "RGB", parts: [1, 2, 255] })).toBe("#0102FF");
	expect(hexOfParts({ model: "HSL", parts: [0, 0, 255] })).toBe("#FFFFFF");
});

it("takes only six digits as a colour", () => {
	expect(typedHex("ea580c")).toBe("#EA580C");
	expect(typedHex("#EA5")).toBeUndefined();
});
