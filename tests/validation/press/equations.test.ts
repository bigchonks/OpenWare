import { expect, test } from "vitest";
import { mathForm } from "../../harness/office/maths.ts";
import {
	descendants,
	makeLine,
	newDocument,
	openFile,
	place,
	placeAtEnd,
	random,
	saveDocx,
	selectText,
	textAt,
	textIn,
	textsIn,
} from "./support.ts";
import {
	equationOf,
	kinds,
	letters,
	newWithEquation,
	OBJECT,
	openPicture,
	savedMaths,
	type,
} from "./support-media.ts";

const PYTHAGORAS = "sup(a,2)+sup(b,2)=sup(c,2)";

test("press.equations.built-in", async () => {
	const tool = await newDocument();
	await tool.run("insert.equation", { equation: "Pythagorean Theorem" });
	expect(kinds(tool)).toEqual(["equation"]);
	expect(textAt(tool, 1)).toBe(OBJECT);
	expect(equationOf(tool)).toMatchObject({
		...{ text: "a^2+b^2=c^2", form: "professional", ownLine: true },
	});
	const docx = await saveDocx(tool);
	const paragraphs = descendants(docx.document, "m:oMathPara");
	expect(paragraphs, "m:oMathPara").toHaveLength(1);
	const maths = descendants(paragraphs[0], "m:oMath");
	expect(maths.map(mathForm)).toEqual([PYTHAGORAS]);
	expect(savedMaths(docx), "m:oMath").toHaveLength(1);
});

test("press.equations.typed", async () => {
	const values = random("press.equations.typed");
	const [x = "", y = ""] = letters(values, 2);
	const [power, index] = [values.int(2, 9), values.int(1, 9)];
	const tool = await newWithEquation();
	expect(equationOf(tool).text).toBe("");
	await type(tool, `${x}^${power} `, "+", `${y}_${index} `);
	expect(equationOf(tool).text).toBe(`${x}^${power}+${y}_${index}`);
	const docx = await saveDocx(tool);
	expect(savedMaths(docx).map(mathForm)).toEqual([`sup(${x},${power})+sub(${y},${index})`]);
	expect(textIn(docx.document)).not.toContain("Type equation here.");
});

test("press.equations.selected", async () => {
	const values = random("press.equations.selected");
	const line = makeLine(values);
	const { text } = line.paragraph(1);
	const chosen = line.word(1, values.int(2, 6));
	const tool = await openFile(line.file);
	await selectText(tool, 1, chosen.text);
	await tool.run("insert.equation");
	expect(textAt(tool, 1)).toBe(text.slice(0, chosen.start) + OBJECT + text.slice(chosen.end));
	expect(kinds(tool)).toEqual(["equation"]);
	expect(equationOf(tool)).toMatchObject({ text: chosen.text, ownLine: false });
	await tool.run("insert.equation");
	expect(kinds(tool)).toEqual([]);
	expect(textsIn(tool)).toEqual([text]);
});

test("press.equations.in-line", async () => {
	const values = random("press.equations.in-line");
	const line = makeLine(values);
	const { text } = line.paragraph(1);
	const { start } = line.word(1, values.int(2, 7));
	const [before, after] = [text.slice(0, start), text.slice(start)];
	const tool = await openFile(line.file);
	await place(tool, 1, start);
	await tool.run("insert.equation", { equation: "Area of Circle" });
	expect(textAt(tool, 1)).toBe(before + OBJECT + after);
	const wrapped = async () => {
		const docx = await saveDocx(tool);
		expect(savedMaths(docx), "m:oMath").toHaveLength(1);
		return descendants(docx.document, "m:oMathPara").flatMap((each) =>
			descendants(each, "m:oMath"),
		);
	};
	expect(await wrapped(), "m:oMath in an m:oMathPara").toHaveLength(0);
	await tool.run("equation.display", { on: true });
	expect(textAt(tool, 1)).toBe(`${before}\v${OBJECT}\v${after}`);
	expect(await wrapped(), "m:oMath in an m:oMathPara").toHaveLength(1);
	await tool.run("equation.display", { on: false });
	expect(textAt(tool, 1)).toBe(before + OBJECT + after);
	expect(equationOf(tool).ownLine).toBe(false);
});

test("press.equations.convert", async () => {
	const tool = await newDocument();
	await type(tool, "\n");
	await place(tool, 1);
	await tool.run("insert.equation", { equation: "Pythagorean Theorem" });
	await place(tool, 2);
	await tool.run("insert.equation", { equation: "Area of Circle" });
	await tool.run("equation.edit", { equation: 1 });
	await tool.run("equation.linear");
	const [first, second] = savedMaths(await saveDocx(tool));
	expect(mathForm(first)).toBe("a^2+b^2=c^2");
	expect(descendants(second, "m:sSup"), "the second equation's m:sSup").toHaveLength(1);
	await tool.run("equation.linear", { all: true });
	expect([1, 2].map((number) => equationOf(tool, number).form)).toEqual(["linear", "linear"]);
	expect(equationOf(tool, 2).text).toBe("A=πr^2");
	await tool.run("equation.professional", { all: true });
	const built = savedMaths(await saveDocx(tool));
	expect(built.map(mathForm)).toEqual([PYTHAGORAS, "A=πsup(r,2)"]);
});

test("press.equations.disabled", async () => {
	const { tool, texts } = await openPicture(random("press.equations.disabled"));
	expect(tool.state().disabled).toContain("insert.equation");
	await tool.run("insert.equation").catch(() => undefined);
	expect(textsIn(tool)).toEqual(texts);
	expect(kinds(tool)).toEqual(["picture"]);
	await placeAtEnd(tool, 3);
	await tool.run("insert.equation");
	expect(textAt(tool, 3)).toBe(`${texts[2]}${OBJECT}`);
	expect(equationOf(tool).text).toBe("");
	expect(tool.state().disabled).toContain("insert.pictures");
});
