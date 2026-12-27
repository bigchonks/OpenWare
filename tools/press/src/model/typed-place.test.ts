import { expect, test } from "vitest";
import { typedAcross, typedDown, typedFromDown } from "./typed-place.ts";

test("A box for a position gives a side or a length in centimetres", () => {
	expect(typedAcross("inside")).toEqual({ horizontal: "inside", left: undefined });
	expect(typedAcross("2,54 cm").left).toBeCloseTo(72, 5);
	expect(typedAcross("-2.54").left).toBeCloseTo(-72, 5);
	for (const text of ["", "far", "1.2.3", "2 in"]) expect(typedAcross(text).left).toBeNaN();
});

test("A side down the page is one of the margins' rather than of a paragraph", () => {
	expect(typedDown("bottom", true)).toMatchObject({
		verticalAlign: "bottom",
		verticalFrom: "margin",
	});
	expect(typedDown("bottom", false)).not.toHaveProperty("verticalFrom");
	expect(typedFromDown("paragraph", true)).toMatchObject({ vertical: 0 });
	expect(typedFromDown("page", true)).not.toHaveProperty("vertical");
});
