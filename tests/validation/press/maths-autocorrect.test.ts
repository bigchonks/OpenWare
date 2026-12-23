import { expect, test } from "vitest";
import { mathForm, mathSwitch } from "../../harness/office/maths.ts";
import {
	descendants,
	dialogSettings,
	expectSettings,
	find,
	findAll,
	problemAfter,
	random,
	word,
} from "./support.ts";
import { equationOf, letters, newWithEquation, saveMaths, type } from "./support-media.ts";

/** Names the list has from the start, with their symbols. */
const GREEK = [
	["alpha", "α"],
	["beta", "β"],
	["gamma", "γ"],
	["delta", "δ"],
	["lambda", "λ"],
	["pi", "π"],
	["omega", "ω"],
] as const;

test("press.maths-autocorrect.name", async () => {
	const [name, symbol] = random("press.maths-autocorrect.name").pick(GREEK);
	const tool = await newWithEquation();
	await type(tool, `\\${name} `, "+", "\\infty ");
	expect(equationOf(tool).text).toBe(`${symbol}+∞`);
});

test("press.maths-autocorrect.own", async () => {
	const values = random("press.maths-autocorrect.own");
	const own = `\\${word(values).toLowerCase()}`;
	const replacement = `${values.int(1, 9)}/${values.int(2, 9)}`;
	const deleted = `\\${values.pick(GREEK)[0]}`;
	const tool = await newWithEquation();
	await tool.run("equation.autocorrect", { addReplacement: { replace: own, with: replacement } });
	await tool.run("equation.autocorrect", { deleteReplacement: deleted });
	await type(tool, `${own} `, "+", `${deleted} `);
	const { text } = equationOf(tool);
	expect(text.slice(0, replacement.length + 1)).toBe(`${replacement}+`);
	expect(text).toContain(deleted);
	const problem = await problemAfter(tool, () =>
		tool.run("equation.autocorrect", { deleteReplacement: deleted }),
	);
	expect(problem).toBe(`There is no replacement for ${deleted}.`);
});

test("press.maths-autocorrect.off", async () => {
	const [name, symbol] = random("press.maths-autocorrect.off").pick(GREEK);
	const tool = await newWithEquation();
	await tool.run("equation.autocorrect", { replaceText: false });
	await type(tool, `\\${name} `);
	expect(equationOf(tool).text).toContain(`\\${name}`);
	expect(equationOf(tool).text).not.toContain(symbol);
});

test("press.maths-autocorrect.functions", async () => {
	const values = random("press.maths-autocorrect.functions");
	const name = values.pick(["sin", "cos", "tan", "cot", "sinh", "cosh"]);
	const [x = ""] = letters(values, 1);
	const missing = word(values);
	const tool = await newWithEquation();
	await type(tool, `${name} `, x);
	await tool.run("equation.professional");
	const maths = await saveMaths(tool);
	expect(mathForm(maths)).toBe(`func(${name},${x})`);
	const [called] = descendants(maths, "m:func");
	const upright = findAll(find(called, "m:fName"), "m:r").map((run) => {
		const properties = find(run, "m:rPr");
		return (
			find(properties, "m:sty")?.attributes["m:val"] === "p" ||
			mathSwitch(find(properties, "m:nor"))
		);
	});
	expect(upright.length, "the runs of m:fName").toBeGreaterThan(0);
	expect(upright, "each is upright").not.toContain(false);
	const problem = await problemAfter(tool, () =>
		tool.run("equation.recognised-functions", { remove: missing }),
	);
	expect(problem).toBe(`${missing} is not in the list.`);
});

test("press.maths-autocorrect.settings", async () => {
	const tool = await newWithEquation();
	await expectSettings(tool, "press.maths-autocorrect");
	expect(await dialogSettings(tool, "equation.autocorrect")).toMatchObject({ replaceText: true });
});
