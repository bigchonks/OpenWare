import { expect, test } from "vitest";
import {
	dialogSettings,
	expectSelected,
	expectSettings,
	makeLine,
	openFile,
	openFixture,
	type Press,
	paragraphAt,
	place,
	problemAfter,
	random,
	runsBetween,
	saveDocx,
	selectText,
	setting,
	textAt,
	word,
} from "./support.ts";
import { changesOf, disabledOf, protect, tracking } from "./support-review.ts";

const READ_ONLY = "No changes (Read-only)";

/** Types where nothing may change; the call may reject or not. */
const typeInVain = (tool: Press, text: string) =>
	tool.run("text.type", { text }).catch(() => undefined);

test("press.restrict-editing.read-only", async () => {
	const values = random("press.restrict-editing.read-only");
	const line = makeLine(values);
	const tool = await openFile(line.file);
	await place(tool, 1);
	await tool.run("review.editing-restriction", { limit: true });
	await tool.run("review.start-protection");
	await typeInVain(tool, word(values));
	expect(textAt(tool, 1)).toBe(line.paragraph(1).text);
	const off = [
		...["text.bold", "comment.new", "tracking.track-changes"],
		...["review.spelling", "review.word-count"],
	];
	expect(disabledOf(tool, ...off)).toEqual(off);
	expect(disabledOf(tool, "review.check-accessibility", "tracking.next")).toEqual([]);
	const attributes = setting(await saveDocx(tool), "w:documentProtection")?.attributes ?? {};
	expect(attributes["w:edit"]).toBe("readOnly");
	expect(["1", "true", "on"]).toContain(attributes["w:enforcement"]);
});

test("press.restrict-editing.kinds", async () => {
	const values = random("press.restrict-editing.kinds");
	const line = makeLine(values);
	const { text: old, start, end } = line.word(1, values.int(2, 6));
	const [text, typed] = [word(values), word(values).toLowerCase()];
	const tool = await openFile(line.file);
	await selectText(tool, 1, old);
	await protect(tool, "Comments");
	await tool.run("text.bold").catch(() => undefined);
	await tool.run("comment.new");
	await tool.run("comment.post", { text });
	expect(runsBetween(paragraphAt(tool, 1), start, end).some((run) => run.bold)).toBe(false);
	expect(tool.state().comments).toMatchObject([{ text, paragraph: 1, start, end }]);
	await tool.run("review.stop-protection");
	await protect(tool, "Tracked changes");
	await selectText(tool, 1, old);
	await tool.run("text.type", { text: typed });
	expect(changesOf(tool)).toEqual([
		["Deleted", "Guest", old],
		["Inserted", "Guest", typed],
	]);
	expect(tracking(tool)).toBe(true);
	expect(disabledOf(tool, "tracking.track-changes")).toHaveLength(1);
});

test("press.restrict-editing.exception", async () => {
	const values = random("press.restrict-editing.exception");
	const line = makeLine(values);
	const { text } = line.paragraph(1);
	const { text: free, start, end } = line.word(1, values.int(2, 6));
	const at = values.int(start + 1, end - 1);
	const tool = await openFile(line.file);
	await selectText(tool, 1, free);
	await tool.run("review.exception", { on: true });
	await protect(tool, READ_ONLY);
	await place(tool, 1, at);
	await tool.run("text.type", { text: "X" });
	await place(tool, 1);
	await typeInVain(tool, "X");
	expect(textAt(tool, 1)).toBe(`${text.slice(0, at)}X${text.slice(at)}`);
	await tool.run("review.next-editable");
	expectSelected(tool, { paragraph: 1, start, end: end + 1 });
});

test("press.restrict-editing.password", async () => {
	const values = random("press.restrict-editing.password");
	const line = makeLine(values);
	const [password, other] = [word(values), word(values).toLowerCase()];
	const first = await openFile(line.file);
	await protect(first, READ_ONLY, password);
	const tool = await openFile(await first.save());
	expect(tool.state().protection).toMatchObject({ type: READ_ONLY, password: true });
	const wrong = () => tool.run("review.stop-protection", { password: other });
	expect(await problemAfter(tool, wrong)).toBe("The password is incorrect.");
	expect(tool.state().protection).not.toBeNull();
	await tool.run("review.stop-protection", { password });
	expect(tool.state().protection).toBeNull();
	await place(tool, 1);
	await tool.run("text.type", { text: "A" });
	expect(textAt(tool, 1)).toBe(`A${line.paragraph(1).text}`);
});

test("press.restrict-editing.viewing", async () => {
	const line = makeLine(random("press.restrict-editing.viewing"));
	const { text } = line.paragraph(1);
	const tool = await openFile(line.file);
	await place(tool, 1);
	await tool.run("tracking.mode", { mode: "Viewing" });
	const off = ["text.bold", "comment.new"];
	expect(disabledOf(tool, ...off, "review.word-count")).toEqual(off);
	await typeInVain(tool, "A");
	expect(textAt(tool, 1)).toBe(text);
	expect(tool.state().protection).toBeNull();
	await tool.run("tracking.mode", { mode: "Editing" });
	await tool.run("text.type", { text: "B" });
	expect(textAt(tool, 1)).toBe(`B${text}`);
});

test("press.restrict-editing.settings", async () => {
	const tool = await openFixture("fox.docx");
	await expectSettings(tool, "press.restrict-editing");
	expect(await dialogSettings(tool, "review.editing-restriction")).toMatchObject({
		limit: false,
		type: READ_ONLY,
	});
});
