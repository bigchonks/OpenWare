// @vitest-environment node
import { expect, it } from "vitest";
import { tabStyle } from "./tab-style.ts";

it("puts a tab stop where the text after the tab starts", () => {
	expect(tabStyle({ width: 40, landing: 72 }, 18)).toEqual({ "tab-size": "72px" });
});

it("takes a box for a tab that is too narrow for a stop, or hangs out of its paragraph", () => {
	expect(tabStyle({ width: 3, landing: 72 }, 18)).toMatchObject({ "inline-size": "3px" });
	expect(tabStyle({ width: 36, landing: 0 }, 18)).toMatchObject({ display: "inline-block" });
});

it("leaves a tab to the browser until its line is measured", () => {
	expect(tabStyle(undefined, 18)).toEqual({});
});
