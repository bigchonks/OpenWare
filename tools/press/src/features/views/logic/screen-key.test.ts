import { expect, test } from "vitest";
import { screenKey } from "./screen-key.ts";

test("The arrows and the page keys turn the screens, and with a held key they do not", () => {
	expect(["ArrowRight", "PageDown"].map(screenKey)).toEqual(["next", "next"]);
	expect(["ArrowLeft", "PageUp"].map(screenKey)).toEqual(["previous", "previous"]);
	expect(["Shift+ArrowRight", "A", "toString"].map(screenKey)).toEqual([
		undefined,
		undefined,
		undefined,
	]);
});
