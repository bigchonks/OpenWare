// @vitest-environment node
import { beforeEach, describe, expect, it } from "vitest";
import { createSession } from "../../headless.ts";
import { notesSelection, selectInNotes } from "../../model/document.ts";

let tool: ReturnType<typeof createSession>;

beforeEach(async () => {
	tool = createSession();
	await tool.run("file.new");
	await tool.run("text.edit", { object: "Title 1" });
});

const paragraphs = () => tool.state().slides[0]?.objects[0]?.text?.paragraphs ?? [];
const runs = () => paragraphs().flatMap((each) => each.runs);
const lines = () => paragraphs().map((each) => each.runs.map((run) => run.text).join(""));

describe("the case commands", () => {
	it("changes words across runs and keeps each run's formatting", async () => {
		await tool.run("text.type", { text: "plan ahead\nnow" });
		await tool.run("text.select", { start: 2, end: 6 });
		await tool.run("text.bold", { on: true });
		await tool.run("select.none");
		await tool.run("text.change-case", { case: "capitalise" });
		expect(lines()).toEqual(["Plan Ahead", "Now"]);
		expect(runs().map((run) => [run.text, run.bold])).toEqual([
			["Pl", false],
			["an A", true],
			["head", false],
			["Now", false],
		]);
	});

	it("keeps all of the text selected when it grows", async () => {
		await tool.run("text.type", { text: "Die Straße hier" });
		await tool.run("text.select", { start: 4, end: 10 });
		await tool.run("text.change-case", { case: "upper" });
		expect(lines()).toEqual(["Die STRASSE hier"]);
		await tool.run("text.change-case", { case: "lower" });
		expect(lines()).toEqual(["Die strasse hier"]);
	});

	it("changes the word around the text cursor, and nothing at a cursor outside of one", async () => {
		await tool.run("text.type", { text: "one two" });
		const steps = tool.state().history.undo.length;
		await tool.run("text.change-case", { case: "upper" });
		expect(lines()).toEqual(["one two"]);
		expect(tool.state().history.undo).toHaveLength(steps);
		await tool.run("text.select", { start: 5, end: 5 });
		await tool.run("text.change-case", { case: "upper" });
		expect(lines()).toEqual(["one TWO"]);
		expect(tool.state().history.undo[0]).toBe("Change Case");
	});

	it("changes the notes while they are edited", async () => {
		await tool.run("slide.notes", { text: "say hello. then stop" });
		selectInNotes({ start: 0, end: 20 });
		await tool.run("text.cycle-case");
		expect(tool.state().slides[0]?.notes).toBe("SAY HELLO. THEN STOP");
		await tool.run("text.cycle-case");
		expect(tool.state().slides[0]?.notes).toBe("Say hello. Then stop");
		expect(notesSelection()).toEqual({ start: 0, end: 20 });
	});

	it("answers a case it does not know with a problem", async () => {
		await tool.run("text.type", { text: "Plan" });
		for (const args of [{}, { case: "title" }, { case: 3 }, { case: null }]) {
			await expect(tool.run("text.change-case", args)).rejects.toThrow();
			expect(tool.state().problem).toBeTruthy();
			expect(lines()).toEqual(["Plan"]);
		}
	});

	it("clears the formatting that is typed next", async () => {
		await tool.run("text.type", { text: "One " });
		await tool.run("text.bold");
		await tool.run("text.clear-formatting");
		await tool.run("text.type", { text: "two" });
		expect(runs().map((run) => [run.text, run.bold])).toEqual([["One two", false]]);
	});
});
