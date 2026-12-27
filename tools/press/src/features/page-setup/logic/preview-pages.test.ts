import { expect, test } from "vitest";
import { type PreviewSetup, previewPages } from "./preview-pages.ts";

const SETUP: PreviewSetup = {
	width: 600,
	height: 800,
	margins: { top: 100, bottom: 100, left: 150, right: 50 },
	count: 1,
	isBeside: true,
	isMirrored: false,
	alignment: "Top",
};

test("The lines start at the margins, or end at the bottom one", () => {
	const [page] = previewPages(SETUP);
	expect(page?.lines[0]).toMatchObject({ left: 150, top: 100, width: 400 });
	const last = previewPages({ ...SETUP, alignment: "Bottom" })[0]?.lines.at(-1);
	expect((last?.top ?? 0) + (last?.height ?? 0)).toBe(700);
});

test("The first of two facing pages has the inside margin at its right", () => {
	const pages = previewPages({ ...SETUP, count: 2, isMirrored: true });
	expect(pages.map(({ lines }) => lines[0]?.left)).toEqual([50, 750]);
});

test("Margins that leave no room, and an empty box, draw a page without lines", () => {
	const margins = { ...SETUP.margins, left: 1584 };
	expect(previewPages({ ...SETUP, margins })[0]?.lines).toEqual([]);
	expect(previewPages({ ...SETUP, width: Number.NaN })[0]).toMatchObject({ width: 1, lines: [] });
});
