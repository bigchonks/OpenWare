import { expect, test } from "vitest";
import type { HeadlessFile } from "../../../packages/tool-sdk/src/headless/index.ts";
import type { Random } from "../../harness/seed.ts";
import {
	dialogSettings,
	expectSettings,
	makeDocument,
	makeLine,
	openFile,
	openFixture,
	type Press,
	paragraphAt,
	place,
	random,
	runsBetween,
	selectText,
	textAt,
	textsIn,
	word,
	writeDocx,
} from "./support.ts";
import { changesOf, makeReview, openTracked, replaceAll } from "./support-review.ts";

interface Versions {
	readonly original: HeadlessFile;
	readonly revised: HeadlessFile;
	readonly before: readonly string[];
	readonly after: readonly string[];
	/** The word of paragraph 3 that differs, in each version. */
	readonly old: string;
	readonly changed: string;
	/** The paragraph only the original has, and the one only the revised document has. */
	readonly gone: string;
	readonly added: string;
}

/** A made report.docx and its changed.docx: a word of paragraph 3 differs, paragraph 10 is gone and one follows paragraph 11. */
function versions(values: Random): Versions {
	const report = makeDocument(values);
	const before = report.paragraphs.map((paragraph) => paragraph.text);
	const old = report.word(3, values.int(2, 8)).text;
	const [changed, added] = [word(values, before).toLowerCase(), word(values, before)];
	const third = report.paragraph(3).text.replace(old, changed);
	const { blocks } = report.spec;
	const kept = [...blocks.slice(0, 2), third, ...blocks.slice(3, 9), ...blocks.slice(10)];
	return {
		original: report.file,
		revised: { name: "revised.docx", bytes: writeDocx({ blocks: [...kept, added] }) },
		...{ before, old, changed, added, gone: report.paragraph(10).text },
		after: [...before.slice(0, 2), third, ...before.slice(3, 9), ...before.slice(10), added],
	};
}

const compare = (tool: Press, file: HeadlessFile, args: Record<string, unknown>) =>
	tool.run("review.compare", { files: [file], ...args });

test("press.compare.changes", async () => {
	const values = random("press.compare.changes");
	const made = versions(values);
	const author = word(values);
	const tool = await openFile(made.original);
	expect(await compare(tool, made.revised, { labelWith: author })).toBe(4);
	expect(tool.state().document.name).toBe("Compare Result 1");
	// A paragraph's change holds its mark too, which the criterion leaves out.
	expect(changesOf(tool).map(([kind, by, text]) => [kind, by, text.trim()])).toEqual([
		["Deleted", author, made.old],
		["Inserted", author, made.changed],
		["Deleted", author, made.gone],
		["Inserted", author, made.added],
	]);
	expect(tool.state().changes.slice(0, 2)).toMatchObject([{ paragraph: 3 }, { paragraph: 3 }]);
});

test("press.compare.accept-reject", async () => {
	const values = random("press.compare.accept-reject");
	const made = versions(values);
	const tool = await openFile(made.original);
	await compare(tool, made.revised, { labelWith: word(values) });
	await tool.run("tracking.accept-all");
	expect(textsIn(tool)).toEqual(made.after);
	await tool.run("edit.undo");
	await tool.run("tracking.reject-all");
	expect(textsIn(tool)).toEqual(made.before);
});

test("press.compare.level", async () => {
	const values = random("press.compare.level");
	const line = makeLine(values);
	const { text } = line.word(1, values.int(2, 6));
	const at = values.pick([1, 3]);
	const letter = text.charAt(at);
	const other = values.pick([..."aeiou"].filter((vowel) => vowel !== letter));
	const changed = text.slice(0, at) + other + text.slice(at + 1);
	const tool = await openFile(line.file);
	await replaceAll(tool, text, changed);
	const levels = [
		["Word level", changed, text],
		["Character level", other, letter],
	] as const;
	for (const [level, deleted, inserted] of levels) {
		await compare(tool, line.file, { showIn: "Original document", level });
		const changes = changesOf(tool).map(([kind, , each]) => [kind, each]);
		expect(changes, level).toEqual([
			["Deleted", deleted],
			["Inserted", inserted],
		]);
		await tool.run("edit.undo");
		expect(textAt(tool, 1), level).toBe(line.paragraph(1).text.replace(text, changed));
	}
});

test("press.compare.formatting", async () => {
	const values = random("press.compare.formatting");
	const line = makeLine(values);
	const { text, start, end } = line.word(1, values.int(2, 6));
	const tool = await openFile(line.file);
	const bold = () => runsBetween(paragraphAt(tool, 1), start, end).some((run) => run.bold);
	await selectText(tool, 1, text);
	await tool.run("text.bold");
	const showIn = "Original document";
	expect(await compare(tool, line.file, { showIn })).toBe(1);
	expect(changesOf(tool).map(([kind, , each]) => [kind, each])).toEqual([["Formatted", text]]);
	expect(bold()).toBe(false);
	await tool.run("edit.undo");
	expect(bold()).toBe(true);
	expect(await compare(tool, line.file, { showIn, formatting: false })).toBe(0);
	expect(changesOf(tool)).toEqual([]);
	expect(bold()).toBe(false);
});

test("press.compare.combine", async () => {
	const values = random("press.compare.combine");
	const review = makeReview(values);
	const typed = `${word(values)} `;
	const tool = await openTracked(review.original);
	await place(tool, 1);
	await tool.run("text.type", { text: typed });
	await tool.run("review.combine", { files: [review.file], unsaved: "discard" });
	await tool.run("review.source-documents", { show: "Both" });
	expect(tool.state().document.name).toBe("Combine Result 1");
	expect(changesOf(tool)).toEqual([
		["Inserted", "Guest", typed],
		["Inserted", review.sam, `${review.very.text} `],
		["Formatted", review.ana, review.fox.text],
		["Deleted", review.sam, `${review.lazy.text} `],
	]);
	expect(tool.state().comments.map(({ author, text }) => [author, text])).toEqual([
		[review.sam, review.first],
		[review.ana, review.second],
	]);
	expect(tool.state().sourceDocuments).toBe("Both");
});

test("press.compare.settings", async () => {
	const tool = await openFixture("report.docx");
	await expectSettings(tool, "press.compare");
	expect(await dialogSettings(tool, "review.compare")).toMatchObject({
		level: "Word level",
		showIn: "New document",
	});
});
