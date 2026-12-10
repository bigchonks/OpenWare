import { expect, test } from "vitest";
import { aLaw } from "./a-law.ts";

test("encodes silence, full scale and the sign as G.711 A-law", () => {
	expect(aLaw(0)).toBe(0xd5);
	expect(aLaw(32767)).toBe(0xaa);
	expect(aLaw(-32768)).toBe(0x2a);
	expect(aLaw(1000) ^ aLaw(-1001)).toBe(0x80);
});
