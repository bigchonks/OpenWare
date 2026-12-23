import { expect, test } from "vitest";
import {
	dialogSettings,
	expectSettings,
	makeDocument,
	makeLine,
	openFile,
	openFixture,
	type Press,
	paragraphAt,
	paragraphsIn,
	place,
	problemAfter,
	random,
	runsBetween,
	saveDocx,
	selectText,
	setting,
	stylesIn,
	textAt,
} from "./support.ts";
import { disabledOf } from "./support-review.ts";

/** Limits formatting as Formatting Restrictions does, and starts protection. */
async function restrict(tool: Press, args: Record<string, unknown> = {}): Promise<void> {
	await tool.run("review.formatting-restrictions", { limit: true, ...args });
	await tool.run("review.start-protection");
}

test("press.restrict-formatting.styles", async () => {
	const values = random("press.restrict-formatting.styles");
	const line = makeLine(values);
	const [allowed = 1, other = 2] = values.shuffle([1, 2, 3]);
	const tool = await openFile(line.file);
	await restrict(tool, { styles: ["Normal", `Heading ${allowed}`] });
	await place(tool, 1);
	await tool.run("style.heading", { level: allowed });
	await tool.run("text.type", { text: "A" });
	expect(await problemAfter(tool, () => tool.run("style.heading", { level: other }))).toBe(
		`The style Heading ${other} is not allowed in this document.`,
	);
	expect(stylesIn(tool)).toEqual([`Heading ${allowed}`]);
	expect(textAt(tool, 1)).toBe(`A${line.paragraph(1).text}`);
});

test("press.restrict-formatting.direct", async () => {
	const values = random("press.restrict-formatting.direct");
	const line = makeLine(values);
	const { text, start, end } = line.word(1, values.int(2, 6));
	const tool = await openFile(line.file);
	await restrict(tool);
	await selectText(tool, 1, text);
	await tool.run("text.bold").catch(() => undefined);
	const off = ["text.bold", "text.italic", "text.font-colour", "paragraph.align-centre"];
	expect(disabledOf(tool, ...off)).toEqual(off);
	expect(runsBetween(paragraphAt(tool, 1), start, end).some((run) => run.bold)).toBe(false);
	const attributes = setting(await saveDocx(tool), "w:documentProtection")?.attributes ?? {};
	expect(["1", "true", "on"]).toContain(attributes["w:formatting"]);
	expect(["1", "true", "on"]).toContain(attributes["w:enforcement"]);
});

test("press.restrict-formatting.remove", async () => {
	const values = random("press.restrict-formatting.remove");
	const report = makeDocument(values);
	const { text, start, end } = report.word(3, values.int(2, 8));
	const args = { limit: true, styles: ["Heading 1", "Heading 2", "List Paragraph"] };
	const tool = await openFile(report.file);
	const bold = () => runsBetween(paragraphAt(tool, 3), start, end).some((run) => run.bold);
	const labels = () => paragraphsIn(tool).map((paragraph) => paragraph.list?.label ?? null);
	const [styles, lists] = [stylesIn(tool), labels()];
	await selectText(tool, 3, text);
	await tool.run("text.bold");
	await expect(tool.run("review.formatting-restrictions", args)).rejects.toThrow(
		"This document may contain formatting or styles that are not allowed. Do you want to remove them?",
	);
	expect(stylesIn(tool)).toEqual(styles);
	expect(bold()).toBe(true);
	await tool.run("review.formatting-restrictions", { ...args, removeOthers: true });
	expect(bold()).toBe(false);
	expect(stylesIn(tool)).toEqual(["Normal", ...styles.slice(1)]);
	expect(labels()).toEqual(lists);
});

test("press.restrict-formatting.themes", async () => {
	const tool = await openFile(makeLine(random("press.restrict-formatting.themes")).file);
	const blocked = ["design.theme", "design.colours", "design.fonts", "design.effects"];
	await restrict(tool, { blockThemes: true });
	expect(disabledOf(tool, ...blocked, "design.style-set")).toEqual(blocked);
	await tool.run("review.stop-protection");
	expect(disabledOf(tool, ...blocked, "design.style-set")).toEqual([]);
});

test("press.restrict-formatting.settings", async () => {
	const tool = await openFixture("fox.docx");
	await expectSettings(tool, "press.restrict-formatting");
	expect(await dialogSettings(tool, "review.formatting-restrictions")).toMatchObject({
		limit: false,
		blockThemes: false,
	});
});
