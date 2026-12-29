// @vitest-environment node
import { expect, it } from "vitest";
import { sizeByKey } from "./size-by-key.ts";

const PANE = { size: 195, least: 100, most: 200, larger: "ArrowUp", smaller: "ArrowDown" };

it("sizes a pane by the arrow keys, Home and End, within its limits", () => {
	expect(sizeByKey("ArrowDown", PANE)).toBe(185);
	expect(sizeByKey("ArrowUp", PANE)).toBe(200);
	expect(sizeByKey("Home", PANE)).toBe(100);
	expect(sizeByKey("End", PANE)).toBe(200);
});

it("leaves other keys alone", () => {
	expect(sizeByKey("ArrowLeft", PANE)).toBeUndefined();
});
