import { expect, test } from "vitest";
import { muLaw } from "./mu-law.ts";

test("encodes silence, full scale and the sign as G.711 μ-law", () => {
	expect(muLaw(0)).toBe(0xff);
	expect(muLaw(32767)).toBe(0x80);
	expect(muLaw(-32768)).toBe(0x00);
	expect(muLaw(-100)).toBe(muLaw(100) & 0x7f);
});
