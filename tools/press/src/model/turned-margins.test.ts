import { expect, test } from "vitest";
import { turnedMargins } from "./turned-margins.ts";

const MARGINS = { top: 1, right: 2, bottom: 3, left: 4 };

test("The top takes the left margin in landscape, and each other side the next one", () => {
	expect(turnedMargins(MARGINS, "landscape")).toEqual({ top: 4, right: 1, bottom: 2, left: 3 });
});

test("Portrait brings back the margins that landscape turned", () => {
	expect(turnedMargins(turnedMargins(MARGINS, "landscape"), "portrait")).toEqual(MARGINS);
});
