// @vitest-environment node
import { beforeEach, describe, expect, it } from "vitest";
import { createSession } from "../../headless.ts";

let tool: ReturnType<typeof createSession>;

beforeEach(async () => {
	tool = createSession();
	await tool.run("file.new");
	await tool.run("text.edit", { object: "Title 1" });
});

function title(): string {
	const paragraphs = tool.state().slides[0]?.objects[0]?.text?.paragraphs ?? [];
	return paragraphs.map((each) => each.runs.map((run) => run.text).join("")).join("\n");
}

const selection = () => tool.state().selection.text;

describe("the text commands", () => {
	it("shows a placeholder's prompt only while it is empty", async () => {
		const prompt = () => tool.state().slides[0]?.objects[0]?.prompt;
		expect(prompt()).toBe("Click to add title");
		await tool.run("text.type", { text: "Plan" });
		expect(prompt()).toBeNull();
	});

	it("extends the selection from where it started, either way", async () => {
		await tool.run("text.type", { text: "one two three" });
		await tool.run("text.select", { start: 4, end: 7 });
		await tool.run("text.move", { unit: "word", select: true });
		expect(selection()).toEqual({ start: 4, end: 8 });
		await tool.run("text.move", { unit: "text", direction: "back", select: true });
		expect(selection()).toEqual({ start: 0, end: 4 });
		await tool.run("text.move", { select: true });
		expect(selection()).toEqual({ start: 1, end: 4 });
		await tool.run("text.move");
		expect(selection()).toEqual({ start: 4, end: 4 });
	});

	it("moves by the lines the text is drawn in", async () => {
		await tool.run("text.type", { text: "word ".repeat(12) });
		await tool.run("text.move", { unit: "text", direction: "back" });
		await tool.run("text.move", { unit: "line-end" });
		const end = selection()?.end ?? 0;
		expect(end).toBeGreaterThan(10);
		expect(end).toBeLessThan(50);
		await tool.run("text.move", { unit: "line" });
		expect(selection()?.end).toBeGreaterThan(end);
		await tool.run("text.move", { unit: "line-end", direction: "back" });
		expect(selection()?.end).toBe(end + 1);
	});

	it("deletes what is selected, else a character or word, and nothing at the text's edges", async () => {
		await tool.run("text.type", { text: "one two\nthree" });
		await tool.run("text.delete");
		await tool.run("text.delete", { direction: "back", unit: "word" });
		expect(title()).toBe("one two\n");
		await tool.run("text.select", { start: 0, end: 2 });
		await tool.run("text.delete", { unit: "word" });
		expect(title()).toBe("e two\n");
		await tool.run("text.delete", { direction: "back" });
		await tool.run("text.delete", { unit: "word" });
		expect(title()).toBe("two\n");
	});

	it("changes nothing while no text is edited, or for bad arguments", async () => {
		await tool.run("text.type", { text: "Plan" });
		const calls: [string, Record<string, unknown>][] = [
			["text.move", { unit: null }],
			["text.move", { unit: "page" }],
			["text.move", { direction: 1e9 }],
			["text.move", { select: "yes" }],
			["text.delete", { unit: "line" }],
			["text.delete", { direction: {} }],
		];
		for (const [command, args] of calls) {
			await expect(tool.run(command, args), command).rejects.toThrow();
		}
		expect(selection()).toEqual({ start: 4, end: 4 });
		await tool.run("select.none");
		await tool.run("text.move", { direction: "back" });
		await tool.run("text.delete", { direction: "back" });
		expect(title()).toBe("Plan");
		expect(selection()).toBeNull();
	});
});
