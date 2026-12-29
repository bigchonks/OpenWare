// @vitest-environment node
import { expect, it } from "vitest";
import { readFormula } from "./effect-formula.ts";

const scope = { ppt_x: 0.5, ppt_y: 0.25, ppt_w: 0.2, ppt_h: 0.1, $: 0.5 };
const resultOf = (text: string) => readFormula(text)?.(scope);

it("works out the values that effects are written in", () => {
	expect(resultOf("#ppt_x")).toBe(0.5);
	expect(resultOf("1+#ppt_h/2")).toBeCloseTo(1.05);
	expect(resultOf("0-ppt_w/2")).toBeCloseTo(-0.1);
	expect(resultOf("#ppt_w*sin(2.5*pi*$)")).toBeCloseTo(0.2 * Math.sin(1.25 * Math.PI));
	expect(resultOf("-(1-2)^2 * max(2, 3)")).toBe(-3);
	expect(resultOf(".5")).toBe(0.5);
});

it("gives nothing for what is no formula", () => {
	for (const text of ["", "1+", "(1", "1 2", "nope(1)", "1;2", "resultOf(1)", "(".repeat(900)]) {
		expect(readFormula(text), text).toBeUndefined();
	}
	expect(readFormula("1+".repeat(2000))).toBeUndefined();
});
