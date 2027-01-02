import { expect, test } from "vitest";
import { createSession } from "../headless.ts";
import { problem } from "./document.ts";

const LETTER =
	"# Snakes\n\nSnakes are **long** reptiles.\n\n- Cobra\n- Python\n\n| Name | Length |\n| --- | --- |\n| Cobra | 4 m |\n\nThe end.";

async function letter() {
	const session = await createSession();
	await session.run("edit.paste-markdown", { text: LETTER });
	return session;
}

const lines = async () => {
	const session = await letter();
	const { about, parts } = session.read?.() ?? { about: "", parts: [] };
	return { session, about, parts: parts.map(({ name, text }) => `${name}: ${text}`) };
};

test("A document reads as its paragraphs, counted from 1, and its tables", async () => {
	const { about, parts } = await lines();
	expect(about).toContain("pages: 1, paragraphs and tables: 6.");
	expect(about).toContain("Styles in use: Normal Inter 12");
	expect(about).toContain("The cursor is in paragraph");
	expect(parts).toEqual([
		"1: [Heading 1] Snakes",
		"2: [Normal] Snakes are {bold: long} reptiles.",
		"3: [List Paragraph, list level 1, •] Cobra",
		"4: [List Paragraph, list level 1, •] Python",
		expect.stringMatching(
			/^Table 1: \[2 rows, 2 columns, .+\]\n {2}row 1: Name \| Length\n {2}row 2: Cobra \| 4 m$/,
		),
		"5: [Normal] The end.",
	]);
});

test("The number of a paragraph is the one commands take, and its look is told where it differs", async () => {
	const session = await letter();
	await session.run("text.select", { paragraph: 5 });
	await session.run("paragraph.align-centre");
	await session.run("text.italic", { on: true });
	expect(session.read?.().parts.at(-1)).toEqual({
		name: "5",
		text: "[Normal, centre, italic] The end.",
	});
	expect(session.read?.().about).toContain('Selected: paragraph 5, from 0 to 8: "The end.".');
});

test("Line spacing is told once for all, and for a paragraph that has another", async () => {
	const session = await letter();
	expect(session.read?.().about).toContain("Line spacing: 1.16 lines.");
	await session.run("text.select", { paragraph: 2 });
	await session.run("paragraph.line-spacing", { lines: 2 });
	expect(session.read?.().parts[1]?.text).toMatch(/^\[Normal, line spacing 2 lines\] /);
});

test("A problem that an agent met goes away again", async () => {
	const session = await letter();
	await expect(session.run("text.select", { paragraph: 0 })).rejects.toThrow("no paragraph 0");
	expect(problem()).toBe("There is no paragraph 0.");
	session.dismissProblem?.();
	expect(problem()).toBeNull();
});
