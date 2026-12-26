import { expect, test } from "vitest";
import { previewLines } from "./preview-lines.ts";

const PLAIN = {
	...{ alignment: "Left", left: 0, right: 0, special: "(none)", by: null },
	...{ before: 0, after: 0, lineSpacing: "Single", at: null },
};

function ownLines(changed: Partial<Parameters<typeof previewLines>[0]>) {
	return previewLines({ ...PLAIN, ...changed }).filter(({ isOwn }) => isOwn);
}

test("A hanging indent leaves the first line out, and a first line indent moves it in", () => {
	const starts = (special: string) =>
		ownLines({ left: 40, special, by: 30 }).map(({ left }) => left);
	expect(starts("Hanging")).toEqual([10, 40, 40, 40]);
	expect(starts("First line")).toEqual([70, 40, 40, 40]);
});

test("Alignment moves the lines or fills them", () => {
	expect(ownLines({ alignment: "Right" }).map(({ left, width }) => left + width)).toEqual([
		450, 450, 450, 450,
	]);
	const widths = (alignment: string) => ownLines({ alignment }).map(({ width }) => width);
	expect(widths("Justified")).toEqual([450, 450, 450, 225]);
	expect(widths("Distributed")).toEqual([450, 450, 450, 450]);
});

test("Spacing parts the lines, and values far too large stay in the picture", () => {
	const tops = (changed: Parameters<typeof ownLines>[0]) => ownLines(changed).map(({ top }) => top);
	expect(tops({ before: 10, lineSpacing: "Exactly", at: 20 })).toEqual([34, 54, 74, 94]);
	expect(Math.max(...tops({ before: 1e9, lineSpacing: "Multiple", at: 1e9 }))).toBeLessThan(300);
	expect(ownLines({ left: 1e9, right: 1e9 }).every(({ width }) => width > 0)).toBe(true);
});
