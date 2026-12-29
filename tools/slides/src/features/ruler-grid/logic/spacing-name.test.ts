// @vitest-environment node
import { expect, it } from "vitest";
import { spacingName } from "./spacing-name.ts";

const CHOICES = { "1 cm": 72 / 2.54, "2 cm": 144 / 2.54 };

it("names a spacing that files round, and no other", () => {
	expect(spacingName(28.35, CHOICES)).toBe("1 cm");
	expect(spacingName(56.69, CHOICES)).toBe("2 cm");
	expect(spacingName(30, CHOICES)).toBeUndefined();
});
