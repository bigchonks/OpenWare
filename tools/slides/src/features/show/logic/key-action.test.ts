// @vitest-environment node
import { expect, it } from "vitest";
import { keyAction } from "./key-action.ts";

const press = (key: string, held = {}) =>
	keyAction({ key, ctrlKey: false, metaKey: false, altKey: false, ...held });

it("knows the presenter's keys, in either case", () => {
	for (const key of ["n", "N", "PageDown", "ArrowRight", "ArrowDown", "Enter", " "]) {
		expect(press(key), key).toBe("next");
	}
	for (const key of ["p", "PageUp", "ArrowLeft", "ArrowUp", "Backspace"]) {
		expect(press(key), key).toBe("previous");
	}
	expect([press("b"), press("."), press("w"), press(",")]).toEqual([
		"black",
		"black",
		"white",
		"white",
	]);
	expect([press("Home"), press("End"), press("Escape")]).toEqual(["first", "last", "end"]);
});

it("leaves other keys, and those held with Ctrl, Alt or Command, alone", () => {
	expect(press("x")).toBeUndefined();
	expect(press("p", { ctrlKey: true })).toBeUndefined();
	expect(press("F1")).toBeUndefined();
});
