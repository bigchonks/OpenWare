// @vitest-environment node
import { beforeEach, describe, expect, it } from "vitest";
import { createSession } from "../../headless.ts";

let tool: ReturnType<typeof createSession>;

beforeEach(async () => {
	tool = createSession();
	await tool.run("file.new");
});

function title(): string {
	const runs = tool.state().slides[0]?.objects[0]?.text?.paragraphs.flatMap((each) => each.runs);
	return (runs ?? []).map((run) => run.text).join("");
}

describe("the selection commands", () => {
	it("types in an empty placeholder and names the slide after it", async () => {
		await tool.run("text.edit", { object: "Title 1" });
		for (const text of "Plan") await tool.run("text.type", { text });
		expect(title()).toBe("Plan");
		expect(tool.state().slides[0]?.name).toBe("Plan");
		expect(tool.state().selection).toMatchObject({
			objects: ["Title 1"],
			editing: "Title 1",
			text: { start: 4, end: 4 },
			pane: "editor",
		});
		await tool.run("select.all");
		await tool.run("text.type", { text: "" });
		expect(title()).toBe("");
	});

	it("goes round the objects, from the first or the last", async () => {
		const selected = () => tool.state().selection.objects;
		await tool.run("select.previous");
		expect(selected()).toEqual(["Subtitle 2"]);
		await tool.run("select.next");
		expect(selected()).toEqual(["Title 1"]);
	});

	it("selects nothing on another slide", async () => {
		await tool.run("slide.new");
		await tool.run("text.edit", { object: "Title 1" });
		await tool.run("slide.previous");
		expect(tool.state().selection).toMatchObject({ slides: [1], objects: [], editing: null });
	});

	it("answers bad arguments with a problem and changes nothing", async () => {
		await tool.run("text.edit", { object: "Title 1" });
		await tool.run("text.type", { text: "Plan" });
		const { problem: _, ...before } = tool.state();
		const calls: [string, Record<string, unknown>][] = [
			["object.select", {}],
			["object.select", { objects: ["Title 1", 3] }],
			["object.select", { objects: ["Nothing"] }],
			["object.select", { objects: [], mode: "range" }],
			["select.area", { left: 0, top: 0, width: Number.NaN, height: 10 }],
			["text.edit", { at: 5 }],
			["text.edit", { at: -1 }],
			["text.type", {}],
			["text.select", { start: 0, end: 1e9 }],
			["text.select", { start: 2, end: 1 }],
		];
		for (const [command, args] of calls) {
			await expect(tool.run(command, args), command).rejects.toThrow();
			const { problem, ...after } = tool.state();
			expect(problem, command).toBeTruthy();
			expect(after).toEqual(before);
		}
	});
});
