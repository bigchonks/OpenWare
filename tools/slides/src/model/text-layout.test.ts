// @vitest-environment node
import { expect, it } from "vitest";
import { ownText, plainParagraph } from "./plain-paragraph.ts";
import type { DrawnRun } from "./text.ts";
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

/** The pieces of a line with "Box" in it, its run changed. */
async function piecesWith(change: Partial<DrawnRun>) {
	const paragraph = plainParagraph("Box", style);
	const runs = paragraph.runs.map((run) => ({ ...run, ...change }));
	const { lines, height } = await layOutText(ownText([{ ...paragraph, runs }]), 200);
	return { pieces: lines[0]?.pieces ?? [], height };
}

it("spaces characters, raises text and draws small capitals", async () => {
	const usual = await piecesWith({});
	const width = usual.pieces[0]?.width ?? 0;
	const spaced = await piecesWith({ spacing: 2 });
	expect(spaced.pieces[0]?.width).toBeCloseTo(width + 6);
	const raised = await piecesWith({ offset: 30 });
	expect(raised.pieces[0]?.format).toMatchObject({ raise: 3, lineSize: 10 });
	expect(raised.pieces[0]?.width).toBeCloseTo((width * 2) / 3);
	expect(raised.height).toBeCloseTo(usual.height);
	const small = await piecesWith({ caps: "small" });
	expect(small.pieces.map(({ text, format }) => [text, format.size])).toEqual([
		["B", 10],
		["OX", 8],
	]);
	expect((await piecesWith({ text: "ß", caps: "all" })).pieces[0]?.text).toBe("SS");
});
