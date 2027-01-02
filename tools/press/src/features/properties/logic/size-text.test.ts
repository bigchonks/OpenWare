import { expect, test } from "vitest";
import { sizeText } from "./size-text.ts";

test("A size is told in the unit that suits it", () => {
	expect(sizeText(0)).toBe("0 bytes");
	expect(sizeText(999)).toBe("999 bytes");
	expect(sizeText(12_480)).toBe("12.5 kB");
	expect(sizeText(3_000_000)).toBe("3 MB");
	expect(sizeText(5e12)).toBe("5,000 GB");
});
