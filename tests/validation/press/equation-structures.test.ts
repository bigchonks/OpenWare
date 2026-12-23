import { expect, test } from "vitest";
import { mathForm, mathSwitch } from "../../harness/office/maths.ts";
import { descendants, find, place, problemAfter, random, word } from "./support.ts";
import {
	equationOf,
	letters,
	newWithEquation,
	pressRight,
	saveMaths,
	type,
} from "./support-media.ts";

test("press.equation-structures.fraction", async () => {
	const [a = "", b = "", c = ""] = letters(random("press.equation-structures.fraction"), 3);
	const tool = await newWithEquation();
	await tool.run("equation.structure", { structure: "Stacked Fraction" });
	await type(tool, a);
	await pressRight(tool);
	await type(tool, b);
	await pressRight(tool);
	await type(tool, `+${c}`);
	expect(mathForm(await saveMaths(tool))).toBe(`frac(${a},${b})+${c}`);
	expect(equationOf(tool).text).toBe(`${a}/${b}+${c}`);
});

test("press.equation-structures.root", async () => {
	const number = random("press.equation-structures.root").int(2, 99);
	const tool = await newWithEquation();
	await tool.run("equation.structure", { structure: "Square Root" });
	await type(tool, String(number));
	const maths = await saveMaths(tool);
	expect(mathForm(maths)).toBe(`root(,${number})`);
	const [root] = descendants(maths, "m:rad");
	expect(mathSwitch(find(root, "m:radPr/m:degHide")), "m:degHide").toBe(true);
});

test("press.equation-structures.sum", async () => {
	const values = random("press.equation-structures.sum");
	const [k = "", n = ""] = letters(values, 2);
	const from = values.int(0, 9);
	const tool = await newWithEquation();
	await tool.run("equation.structure", { structure: "Summation with Limits" });
	await type(tool, `${k}=${from}`);
	await pressRight(tool);
	await type(tool, n);
	await pressRight(tool);
	await type(tool, k);
	const maths = await saveMaths(tool);
	expect(mathForm(maths)).toBe(`nary(${k}=${from},${n},${k})`);
	const [sum] = descendants(maths, "m:nary");
	const property = (name: string) => find(sum, `m:naryPr/${name}`)?.attributes["m:val"];
	expect([property("m:chr"), property("m:limLoc")]).toEqual(["∑", "undOvr"]);
});

test("press.equation-structures.matrix", async () => {
	const values = random("press.equation-structures.matrix");
	const numbers = [1, 2, 3, 4].map(() => values.int(1, 99));
	const tool = await newWithEquation();
	await tool.run("equation.structure", { structure: "2 x 2 Matrix in Parentheses" });
	for (const [index, number] of numbers.entries()) {
		if (index > 0) await pressRight(tool);
		await type(tool, String(number));
	}
	const [one, two, three, four] = numbers;
	expect(mathForm(await saveMaths(tool))).toBe(
		`brackets(matrix(row(${one},${two}),row(${three},${four})))`,
	);
});

test("press.equation-structures.selected", async () => {
	const values = random("press.equation-structures.selected");
	const [x = "", y = ""] = letters(values, 2);
	const missing = word(values);
	const tool = await newWithEquation();
	await type(tool, `${x}+${y}`);
	await tool.run("equation.edit", { equation: 1, start: 0, end: 3 });
	await tool.run("equation.structure", { structure: "Parentheses" });
	expect(mathForm(await saveMaths(tool))).toBe(`brackets(${x}+${y})`);
	expect(equationOf(tool).text).toBe(`(${x}+${y})`);
	const problem = await problemAfter(tool, () =>
		tool.run("equation.structure", { structure: missing }),
	);
	expect(problem).toBe(`There is no structure named ${missing}.`);
	expect(equationOf(tool).text).toBe(`(${x}+${y})`);
});

test("press.equation-structures.symbols", async () => {
	const values = random("press.equation-structures.symbols");
	const [first = "", second = ""] = values.shuffle([..."±∞×≤≥≠≈"]);
	const tool = await newWithEquation();
	await tool.run("equation.symbol", { symbol: first });
	await tool.run("equation.symbol", { symbol: second });
	expect(equationOf(tool).text).toBe(first + second);
	await place(tool, 1, 1);
	expect(tool.state().disabled).toEqual(
		expect.arrayContaining(["equation.symbol", "equation.structure"]),
	);
});
