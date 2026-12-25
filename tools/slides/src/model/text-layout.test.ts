// @vitest-environment node
import { expect, it } from "vitest";
import { ownText, plainParagraph } from "./plain-paragraph.ts";
import { layOutText } from "./text-layout.ts";

const style = { size: 10 };

it("breaks a text into lines that fit its room, one below the other", async () => {
	const text = ownText([plainParagraph("Several words that need more than one line", style)]);
	const { lines, height } = await layOutText(text, 80);
	expect(lines.length).toBeGreaterThan(2);
	expect(height).toBeCloseTo(lines.length * 12);
	for (const [index, { top, bottom, baseline }] of lines.entries()) {
		expect(top).toBeCloseTo(index * 12);
		expect(baseline).toBeGreaterThan(top);
		expect(baseline).toBeLessThan(bottom);
	}
});

it("leaves the space before a paragraph out at the top", async () => {
	const spaced = plainParagraph("One", { ...style, spaceBefore: 6 });
	const { lines } = await layOutText(ownText([spaced, spaced]), 200);
	expect(lines.map(({ top }) => Math.round(top))).toEqual([0, 18]);
});
