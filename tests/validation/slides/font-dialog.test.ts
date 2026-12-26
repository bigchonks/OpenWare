import { expect, test } from "vitest";
import { objectNamed, problemAfter, selectObjects, textOf } from "./support.ts";
import {
	boxOf,
	colourIn,
	inRun,
	isOn,
	openMade,
	perCharacter,
	runsOf,
	savedShape,
	selectText,
} from "./support-text.ts";

test("slides.font-dialog.underline", async () => {
	const { values, tool } = await openMade("slides.font-dialog.underline");
	const accent = values.int(1, 6);
	await selectObjects(tool, 1, "Title 1");
	await tool.run("format.font", { underline: "Double line", underlineColour: `Accent ${accent}` });
	const runs = runsOf(await savedShape(tool, 1, "Title 1"));
	expect(runs.length).toBeGreaterThan(0);
	for (const run of runs) {
		expect(run.underline, `u of ${run.text}`).toBe("dbl");
		expect(colourIn(inRun(run, "a:uFill/a:solidFill")), `a:uFill of ${run.text}`).toBe(
			`accent${accent}`,
		);
	}
});

test("slides.font-dialog.effects", async () => {
	const { deck, tool } = await openMade("slides.font-dialog.effects");
	const box = boxOf(deck);
	await selectObjects(tool, 3, box.name);
	await tool.run("format.font", {
		doubleStrikethrough: true,
		smallCaps: true,
		equaliseHeight: true,
	});
	const first = runsOf(await savedShape(tool, 3, box.name));
	expect(first.map((run) => run.text).join("")).toBe(box.text);
	for (const run of first) {
		expect(run.properties, run.text).toMatchObject({ strike: "dblStrike", cap: "small" });
		expect(isOn(run.properties.normalizeH), `normalizeH of ${run.text}`).toBe(true);
	}
	await tool.run("format.font", { allCaps: true });
	const second = runsOf(await savedShape(tool, 3, box.name));
	expect(second.map((run) => run.text).join("")).toBe(box.text);
	for (const run of second) {
		expect(run.properties, run.text).toMatchObject({ strike: "dblStrike", cap: "all" });
		expect(isOn(run.properties.normalizeH), `normalizeH of ${run.text}`).toBe(true);
	}
	expect(textOf(objectNamed(tool, box.name, 3))).toBe(box.text);
});

test("slides.font-dialog.script-keys", async () => {
	const { values, deck, tool } = await openMade("slides.font-dialog.script-keys");
	const box = boxOf(deck);
	const at = values.int(0, box.text.length - 1);
	const only = (baseline: string) =>
		[...box.text].map((_, index) => (index === at ? baseline : undefined));
	const baselines = async () =>
		perCharacter(await savedShape(tool, 3, box.name), (run) => run.properties.baseline);
	await selectText(tool, 3, box.name, [at, at + 1]);
	await tool.run("text.superscript");
	expect(await baselines()).toEqual(only("30000"));
	await tool.run("text.subscript");
	expect(await baselines()).toEqual(only("-25000"));
});

test("slides.font-dialog.offset", async () => {
	const { values, deck, tool } = await openMade("slides.font-dialog.offset");
	const box = boxOf(deck);
	const at = values.int(0, box.text.length - 1);
	const offset = values.int(1, 100);
	const expected = [...box.text].map((_, index) =>
		index === at ? String(offset * 1000) : undefined,
	);
	const baselines = async () =>
		perCharacter(await savedShape(tool, 3, box.name), (run) => run.properties.baseline);
	await selectText(tool, 3, box.name, [at, at + 1]);
	await tool.run("format.font", { superscript: true, offset });
	expect(await baselines()).toEqual(expected);
	const wrong = values.int(101, 999);
	const problem = await problemAfter(tool, () => tool.run("format.font", { offset: wrong }));
	expect(problem).toContain("Offset");
	expect(problem).toContain("-100");
	expect(problem).toContain("100");
	expect(await baselines()).toEqual(expected);
});

test("slides.font-dialog.spacing", async () => {
	const { values, tool } = await openMade("slides.font-dialog.spacing");
	const presets = { "very-tight": -300, tight: -150, loose: 300, "very-loose": 600 } as const;
	const preset = values.pick(Object.keys(presets) as (keyof typeof presets)[]);
	const by = values.int(1, 40) / 2;
	const kerningFrom = values.int(8, 72);
	await selectObjects(tool, 1, "Title 1");
	await tool.run("text.character-spacing", { spacing: preset });
	const spaced = runsOf(await savedShape(tool, 1, "Title 1"));
	expect(spaced.length).toBeGreaterThan(0);
	for (const run of spaced)
		expect(run.properties.spc, `spc of ${run.text}`).toBe(String(presets[preset]));
	await tool.run("format.font", { spacing: "Condensed", by, kerning: true, kerningFrom });
	const runs = runsOf(await savedShape(tool, 1, "Title 1"));
	expect(runs.length).toBeGreaterThan(0);
	for (const run of runs) {
		expect(run.properties.spc, `spc of ${run.text}`).toBe(String(-by * 100));
		expect(run.properties.kern, `kern of ${run.text}`).toBe(String(kerningFrom * 100));
	}
	// Kerning for fonts is left out, so it stays on.
	await tool.run("format.font", { kerningFrom: kerningFrom + 1 });
	for (const run of runsOf(await savedShape(tool, 1, "Title 1"))) {
		expect(run.properties.spc, `spc of ${run.text}`).toBe(String(-by * 100));
		expect(run.properties.kern, `kern of ${run.text}`).toBe(String((kerningFrom + 1) * 100));
	}
});
