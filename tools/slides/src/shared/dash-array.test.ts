// @vitest-environment node
import { expect, it } from "vitest";
import { dashArray } from "./dash-array.ts";

it("gives dashes in line widths, and none for an unbroken line or an unknown dash", () => {
	expect(dashArray({ dash: "dashDot", width: 2, cap: "flat" })).toBe("8 6 2 6");
	expect(dashArray({ dash: "solid", width: 2, cap: "flat" })).toBe("none");
	expect(dashArray({ dash: "toString", width: 2, cap: "flat" })).toBe("none");
});

it("leaves room for caps, so round dots are dots", () => {
	expect(dashArray({ dash: "sysDot", width: 3, cap: "rnd" })).toBe("0 6");
});
