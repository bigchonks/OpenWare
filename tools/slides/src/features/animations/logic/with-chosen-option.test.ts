// @vitest-environment node
import { expect, it } from "vitest";
import { withChosenOption } from "./with-chosen-option.ts";

const LISTS = [
	["Clockwise", "Counterclockwise"],
	["Half Spin", "Full Spin"],
];
const usual = ["Clockwise", "Full Spin"];

it("changes the option of one list alone", () => {
	const chosen = ["Counterclockwise", "Full Spin"];
	expect(withChosenOption(LISTS, { chosen, usual }, "Half Spin")).toEqual([
		"Counterclockwise",
		"Half Spin",
	]);
});

it("takes the usual options where none is known", () => {
	expect(withChosenOption(LISTS, { chosen: [], usual }, "Counterclockwise")).toEqual([
		"Counterclockwise",
		"Full Spin",
	]);
});
