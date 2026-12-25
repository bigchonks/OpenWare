import { expect, test } from "vitest";
import { fitsAbove } from "./fits-above.ts";

const page = { width: 595, height: 842 };
const frame = { left: 100, top: 20, width: 100, height: 100, rotation: 0 };

test("Has no room above a frame at the top of the page, until that is turned", () => {
	expect(fitsAbove(frame, page, 30)).toBe(false);
	expect(fitsAbove(frame, page, 20)).toBe(true);
	expect(fitsAbove({ ...frame, rotation: 90 }, page, 30)).toBe(true);
});
