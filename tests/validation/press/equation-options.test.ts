import { expect, test } from "vitest";
import { expectDialog } from "../../harness/office/dialog.ts";
import { mathForm, mathSwitch, mathText } from "../../harness/office/maths.ts";
import {
	descendants,
	find,
	newDocument,
	type Press,
	random,
	saveDocx,
	setting,
	word,
} from "./support.ts";
import { equationOf, kinds, letters, newWithEquation, saveMaths, type } from "./support-media.ts";

/** A new document with the Pythagorean Theorem inserted and the cursor in it. */
async function newWithPythagoras(): Promise<Press> {
	const tool = await newDocument();
	await tool.run("insert.equation", { equation: "Pythagorean Theorem" });
	return tool;
}

test("press.equation-options.latex", async () => {
	const [a = "", b = ""] = letters(random("press.equation-options.latex"), 2);
	const latex = `\\frac{${a}}{${b}}`;
	const tool = await newWithEquation();
	await tool.run("equation.input-format", { format: "LaTeX" });
	await type(tool, latex);
	await tool.run("equation.professional");
	expect(mathForm(await saveMaths(tool))).toBe(`frac(${a},${b})`);
	await tool.run("equation.linear");
	expect(equationOf(tool)).toMatchObject({ text: latex, form: "linear" });
	await tool.run("equation.input-format", { format: "Unicode" });
	expect(equationOf(tool).text).toBe(`${a}/${b}`);
});

test("press.equation-options.text", async () => {
	const values = random("press.equation-options.text");
	const [x = "", y = ""] = letters(values, 2);
	const text = `if ${y}^${values.int(2, 9)} `;
	const tool = await newWithEquation();
	await type(tool, `${x}=${values.int(1, 9)} `);
	await tool.run("equation.normal-text", { on: true });
	await type(tool, text);
	const maths = await saveMaths(tool);
	const plain = descendants(maths, "m:r").filter((run) => mathSwitch(find(run, "m:rPr/m:nor")));
	expect(plain.map(mathText).join(""), "the text of the runs with m:nor").toBe(text);
	expect(descendants(maths, "m:sSup"), "m:sSup").toEqual([]);
});

test("press.equation-options.convert-off", async () => {
	const values = random("press.equation-options.convert-off");
	const [x = ""] = letters(values, 1);
	const power = values.int(2, 9);
	const tool = await newWithEquation();
	await tool.run("equation.options", { autoConvert: false });
	await type(tool, `${x}^${power} `);
	const typed = await saveMaths(tool);
	expect(mathText(typed)).toBe(`${x}^${power} `);
	expect(descendants(typed, "m:sSup"), "m:sSup").toEqual([]);
	await tool.run("equation.professional");
	expect(mathForm(await saveMaths(tool))).toBe(`sup(${x},${power})`);
});

test("press.equation-options.saved", async () => {
	const leftMargin = random("press.equation-options.saved").int(10, 100);
	const tool = await newWithPythagoras();
	await tool.run("equation.options", {
		...{ breakLines: "After", naryLimits: "side", justification: "Left", leftMargin },
	});
	const properties = setting(await saveDocx(tool), "m:mathPr");
	const value = (name: string) => find(properties, name)?.attributes["m:val"];
	expect(["m:mathFont", "m:brkBin", "m:naryLim", "m:defJc", "m:lMargin"].map(value)).toEqual([
		...["Cambria Math", "after", "subSup", "left", String(leftMargin * 20)],
	]);
});

test("press.equation-options.save", async () => {
	const name = word(random("press.equation-options.save"));
	const tool = await newWithPythagoras();
	await tool.run("equation.save", { name });
	await tool.run("file.new", { unsaved: "discard" });
	await tool.run("insert.equation", { equation: name });
	expect(kinds(tool)).toEqual(["equation"]);
	expect(equationOf(tool).text).toBe("a^2+b^2=c^2");
	await expect(tool.run("equation.save", { name })).rejects.toThrow(
		`Do you want to redefine ${name}?`,
	);
	await tool.run("file.new", { unsaved: "discard" });
	await tool.run("insert.equation", { equation: name });
	expect(equationOf(tool).text, "the saved equation").toBe("a^2+b^2=c^2");
});

test("press.equation-options.settings", async () => {
	const tool = await newWithEquation();
	await expectDialog(
		tool,
		"equation.options",
		{
			...{ defaultFont: "Cambria Math", autoConvert: true, reduceNested: false },
			...{ copyAs: "Linear Format", breakLines: "Before", subtraction: "--" },
			...{ integralLimits: "side", naryLimits: "above-below", useDisplay: true },
			...{ leftMargin: 0, rightMargin: 0, justification: "Centred as group" },
			...{ wrappedLines: "indent", wrapIndent: 72 },
		},
		[
			{ defaultFont: "STIX Two Math" },
			{ autoConvert: false },
			{ reduceNested: true },
			{ copyAs: "MathML" },
			{ breakLines: "After" },
			// Subtraction is disabled unless the lines repeat the operator.
			{ breakLines: "Duplicate", subtraction: "+-" },
			{ integralLimits: "above-below" },
			{ naryLimits: "side" },
			{ useDisplay: false },
			{ leftMargin: 36 },
			{ rightMargin: 48 },
			{ justification: "Left" },
			{ wrappedLines: "right" },
			{ wrapIndent: 144 },
		],
	);
});
