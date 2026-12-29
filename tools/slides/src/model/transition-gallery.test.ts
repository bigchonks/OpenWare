// @vitest-environment node
import { expect, it } from "vitest";
import {
	choiceOf,
	optionGroups,
	TRANSITION_NAMES,
	usualChoice,
	writtenEffect,
} from "./transition-gallery.ts";
import { element } from "./xml.ts";

it("reads back every transition with each of its options from what a file writes for it", () => {
	for (const name of TRANSITION_NAMES) {
		const usual = usualChoice(name);
		for (const [place, group] of optionGroups(name).entries()) {
			for (const option of group) {
				const options = usual.options.map((each, index) => (index === place ? option : each));
				expect(choiceOf(writtenEffect({ name, options }))).toEqual({ name, options });
			}
		}
		expect(choiceOf(writtenEffect(usual))).toEqual(usual);
	}
});

it("takes an attribute that is left out as the standard does, and lists no other effect", () => {
	const read = (name: string, attributes = {}) =>
		choiceOf({ element: element(name, attributes), isInward: false });
	expect(read("p:push")?.options).toEqual(["From Right"]);
	expect(read("p:fade", { thruBlk: "true" })?.options).toEqual(["Through Black"]);
	expect(read("p:newsflash")).toBeUndefined();
	expect(read("p:push", { dir: "sideways" })).toBeUndefined();
});
