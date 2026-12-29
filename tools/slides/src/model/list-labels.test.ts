// @vitest-environment node
import { expect, it } from "vitest";
import { listLabels } from "./list-labels.ts";
import { element } from "./xml.ts";

const numbered = (type: string, startAt?: number) => element("a:buAutoNum", { type, startAt });

it("counts each level on its own and starts again after a lesser level", () => {
	const [first, inner] = [numbered("arabicPeriod"), numbered("alphaLcParenR")];
	const items = [
		{ level: 1, bullet: first },
		{ level: 2, bullet: inner },
		{ level: 2, bullet: inner },
		{ level: 1, bullet: first },
		{ level: 2, bullet: inner },
	];
	expect(listLabels(items)).toEqual(["1.", "a)", "b)", "2.", "a)"]);
});

it("writes Roman numerals and bullets, and starts a list again after a break", () => {
	const roman = numbered("romanUcPeriod", 9);
	const items = [
		{ level: 1, bullet: roman },
		{ level: 1, bullet: roman },
		{ level: 1, bullet: element("a:buChar", { char: "•" }) },
		{ level: 1, bullet: undefined },
		{ level: 1, bullet: roman },
	];
	expect(listLabels(items)).toEqual(["IX.", "X.", "•", "", "IX."]);
});
