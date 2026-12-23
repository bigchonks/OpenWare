import { expect, test } from "vitest";
import {
	descendants,
	find,
	objectNamed,
	objectNames,
	openFixture,
	random,
	type Slides,
	savePptx,
	shapeNamed,
	slideAt,
	textOf,
	type XmlElement,
} from "./support.ts";
import { expectDialog, makeSound, mathText, savedMaths, savedSlide } from "./support-media.ts";

const LETTERS = [..."abcdfghkmnpqrstuvwxyz"];

/** The equations saved in TextBox 1 of a presentation's first slide, as m:oMath elements. */
async function savedEquations(tool: Slides): Promise<XmlElement[]> {
	return savedMaths(shapeNamed(savedSlide(await savePptx(tool)), "TextBox 1"));
}

test("slides.equations.builtin", async () => {
	const tool = await openFixture("blank.pptx");
	await tool.run("insert.equation", { equation: "Pythagorean Theorem" });
	expect(objectNames(slideAt(tool, 1))).toEqual(["TextBox 1"]);
	expect(objectNamed(tool, "TextBox 1", 1).equations).toHaveLength(1);
	const maths = await savedEquations(tool);
	expect(maths, "m:oMath").toHaveLength(1);
	const powers = descendants(maths[0], "m:sSup").map((power) => [
		mathText(find(power, "m:e")),
		mathText(find(power, "m:sup")),
	]);
	expect(powers, "the m:sSup bases and superscripts").toEqual([
		["a", "2"],
		["b", "2"],
		["c", "2"],
	]);
	expect(mathText(maths[0]), "the equation's text in order").toBe("a2+b2=c2");
	await tool.run("equation.linear");
	expect(objectNamed(tool, "TextBox 1", 1).equations).toEqual([
		expect.objectContaining({ form: "linear", text: "a^2+b^2=c^2" }),
	]);
});

test("slides.equations.new", async () => {
	const values = random("slides.equations.new");
	const [base, power] = [values.pick(LETTERS), String(values.int(2, 9))];
	const tool = await openFixture("blank.pptx");
	await tool.run("insert.equation");
	const box = objectNamed(tool, "TextBox 1", 1);
	expect(box.kind).toBe("text-box");
	expect(box.equations).toEqual([
		expect.objectContaining({ text: "", prompt: "Type equation here." }),
	]);
	expect(textOf(box)).not.toContain("Type equation here.");
	await tool.run("text.type", { text: `${base}^${power}` });
	await tool.run("equation.professional");
	expect(objectNamed(tool, "TextBox 1", 1).equations).toHaveLength(1);
	const maths = await savedEquations(tool);
	expect(maths, "m:oMath").toHaveLength(1);
	const powers = descendants(maths[0], "m:sSup").map((each) => [
		mathText(find(each, "m:e")),
		mathText(find(each, "m:sup")),
	]);
	expect(powers, "the m:sSup's base and superscript").toEqual([[base, power]]);
});

test("slides.equations.structure", async () => {
	const values = random("slides.equations.structure");
	const number = String(values.int(2, 99));
	const tool = await openFixture("blank.pptx");
	await tool.run("insert.equation");
	await tool.run("equation.structure", { structure: "Square Root" });
	await tool.run("text.type", { text: number });
	const [maths] = await savedEquations(tool);
	const roots = descendants(maths, "m:rad");
	expect(roots, "m:rad").toHaveLength(1);
	const hidden = find(roots[0], "m:radPr/m:degHide");
	expect(hidden, "m:degHide").toBeDefined();
	expect(["0", "off", "false"]).not.toContain(hidden?.attributes["m:val"] ?? "1");
	expect(mathText(find(roots[0], "m:e")), "the text under the root").toBe(number);
	expect(mathText(find(roots[0], "m:deg")), "the degree").toBe("");
});

test("slides.equations.latex", async () => {
	const values = random("slides.equations.latex");
	const top = values.pick(LETTERS);
	const bottom = values.pick(LETTERS.filter((letter) => letter !== top));
	const latex = `\\frac{${top}}{${bottom}}`;
	const tool = await openFixture("blank.pptx");
	await tool.run("insert.equation");
	await tool.run("text.type", { text: latex });
	await tool.run("equation.latex-to-math");
	const [maths] = await savedEquations(tool);
	const fractions = descendants(maths, "m:f");
	expect(fractions, "m:f").toHaveLength(1);
	expect(mathText(find(fractions[0], "m:num")), "the numerator").toBe(top);
	expect(mathText(find(fractions[0], "m:den")), "the denominator").toBe(bottom);
	await tool.run("equation.math-to-latex");
	expect(objectNamed(tool, "TextBox 1", 1).equations[0]?.text).toBe(latex);
});

test("slides.equations.disabled", async () => {
	const sound = makeSound(random("slides.equations.disabled"));
	const tool = await openFixture("blank.pptx");
	await tool.run("insert.audio", { files: [sound.file] });
	expect(tool.state().disabled).toContain("insert.equation");
	await tool.run("insert.equation").catch(() => undefined);
	expect(slideAt(tool, 1).objects.map((object) => [object.name, object.kind])).toEqual([
		[sound.stem, "audio"],
	]);
});

test("slides.equations.settings", async () => {
	const values = random("slides.equations.settings");
	const tool = await openFixture("blank.pptx");
	await tool.run("insert.equation");
	await expectDialog(tool, "equation.options", { copyAs: "Linear Format", breakLines: "Before" }, [
		{ copyAs: "MathML" },
		{ breakLines: values.pick(["After", "Duplicate"]) },
	]);
});
