import { expect, test } from "vitest";
import { numbers, objectNamed, problemAfter, savePptx, selectObjects, themeOf } from "./support.ts";
import { boxOf, FONTS, openMade, runsOf, shapeIn, stateRuns, type Values } from "./support-text.ts";

/** Two different bundled fonts other than Inter, which deck.pptx alone uses. */
function twoFonts(values: Values): [string, string] {
	const [one = "Lato", other = "Roboto"] = values.shuffle(FONTS.filter((font) => font !== "Inter"));
	return [one, other];
}

const alphabetical = (fonts: readonly string[]) => [...fonts].sort((a, b) => a.localeCompare(b));

test("slides.replace-fonts.list", async () => {
	const { values, deck, tool } = await openMade("slides.replace-fonts.list");
	const [font] = twoFonts(values);
	await selectObjects(tool, 3, boxOf(deck).name);
	await tool.run("text.font", { font });
	expect(tool.state().presentation.fonts).toEqual(alphabetical(["Inter", font]));
});

test("slides.replace-fonts.replace", async () => {
	const { values, deck, tool } = await openMade("slides.replace-fonts.replace");
	const box = boxOf(deck);
	const [font, other] = twoFonts(values);
	await selectObjects(tool, 3, box.name);
	await tool.run("text.font", { font });
	await tool.run("format.replace-fonts", { replace: font, withFont: other });
	const pptx = await savePptx(tool);
	const runs = runsOf(shapeIn(pptx, 3, box.name));
	expect(runs.map((run) => run.text).join("")).toBe(box.text);
	for (const run of runs) expect(run.font, `a:latin of ${run.text}`).toBe(other);
	for (const slide of numbers(1, 3)) {
		for (const run of runsOf(shapeIn(pptx, slide, "Title 1"))) {
			expect([null, "+mj-lt"], `slide ${slide}'s title`).toContain(run.font);
		}
		const heading = themeOf(tool, slide).fonts.heading;
		for (const run of stateRuns(objectNamed(tool, "Title 1", slide)))
			expect(run.font).toBe(heading);
	}
	expect(tool.state().presentation.fonts).not.toContain(font);
});

test("slides.replace-fonts.theme", async () => {
	const { values, tool } = await openMade("slides.replace-fonts.theme");
	const [font] = twoFonts(values);
	await tool.run("format.replace-fonts", { replace: "Inter", withFont: font });
	const pptx = await savePptx(tool);
	expect(pptx.masters[0]?.theme.fonts).toMatchObject({ major: font, minor: font });
	for (const [index, slide] of pptx.slides.entries()) {
		const placeholders = slide.shapes.filter(
			(shape) => shape.placeholder !== null && shape.text !== null,
		);
		for (const run of placeholders.flatMap(runsOf)) {
			expect([null, "+mj-lt", "+mn-lt"], `a:latin on slide ${index + 1}`).toContain(run.font);
		}
	}
	for (const slide of tool.state().slides) {
		const placeholders = slide.objects.filter((object) => object.placeholder !== null);
		for (const run of placeholders.flatMap(stateRuns)) expect(run.font, run.text).toBe(font);
	}
});

test("slides.replace-fonts.unused", async () => {
	const { values, tool } = await openMade("slides.replace-fonts.unused");
	const [unused, other] = twoFonts(values);
	const problem = await problemAfter(tool, () =>
		tool.run("format.replace-fonts", { replace: unused, withFont: other }),
	);
	expect(problem).not.toBe("");
	expect(themeOf(tool, 1).fonts).toEqual({ heading: "Inter", body: "Inter" });
	expect(tool.state().presentation.fonts).toEqual(["Inter"]);
	for (const slide of tool.state().slides) {
		for (const run of slide.objects.flatMap(stateRuns)) expect(run.font, run.text).toBe("Inter");
	}
});
