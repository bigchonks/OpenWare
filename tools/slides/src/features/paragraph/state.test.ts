// @vitest-environment node
import { beforeEach, describe, expect, it } from "vitest";
import { createSession } from "../../headless.ts";
import { paragraphsNow } from "../../model/format-paragraphs.ts";
import { layoutShown } from "./state.ts";

let tool: ReturnType<typeof createSession>;

beforeEach(async () => {
	tool = createSession();
	await tool.run("file.new");
	await tool.run("text.edit", { object: "Title 1" });
	await tool.run("text.type", { text: "One\nTwo\nThree" });
	await tool.run("select.none");
});

const settings = (typed = {}) =>
	tool.run("dialog.settings", { command: "format.paragraph", settings: typed });
const alignments = () => paragraphsNow().map((paragraph) => paragraph.align);

/** Selects from `start` to `end` of the title while `action` runs, then the title as an object. */
async function within([start, end]: [number, number], action: () => Promise<unknown>) {
	await tool.run("text.select", { object: "Title 1", start, end });
	await action();
	await tool.run("select.none");
}

describe("the paragraph commands", () => {
	it("act on the paragraphs that hold some of the selected text", async () => {
		await within([1, 4], () => tool.run("paragraph.align-right"));
		expect(alignments()).toEqual(["r", "ctr", "ctr"]);
		await within([1, 5], () => tool.run("paragraph.justify"));
		expect(alignments()).toEqual(["just", "just", "ctr"]);
		expect(tool.state().pressed).toEqual([]);
	});

	it("mirror the alignment as the direction turns round, once", async () => {
		await tool.run("paragraph.align-left");
		await tool.run("paragraph.direction", { direction: "right-to-left" });
		await tool.run("paragraph.direction", { direction: "right-to-left" });
		expect(alignments()).toEqual(["r", "r", "r"]);
		expect(layoutShown().isRightToLeft).toBe(true);
		await tool.run("paragraph.direction", { direction: "left-to-right" });
		expect(tool.state().pressed).toEqual(["Align Left"]);
	});

	it("place the text in its object", async () => {
		await tool.run("text.align-text", { position: "middle-centred" });
		expect(layoutShown().position).toBe("middle-centred");
		await tool.run("text.align-text", { position: "top" });
		expect(layoutShown().position).toBe("top");
	});

	it("show blank in the dialog where the paragraphs differ, and keep what is not given", async () => {
		await within([0, 0], () => tool.run("format.paragraph", { before: 10, alignment: "Right" }));
		expect(await settings()).toMatchObject({ before: null, alignment: "", special: "(none)" });
		await tool.run("format.paragraph", { special: "First line", lineSpacing: "Double" });
		expect(await settings()).toMatchObject({ before: null, by: 36, lineSpacing: "Double" });
		expect(paragraphsNow().map((paragraph) => paragraph.spaceBefore.value)[0]).toBe(10);
		expect(await settings({ after: 7 })).toMatchObject({ after: 7 });
		expect(await settings()).not.toMatchObject({ after: 7 });
	});

	it("answer bad arguments with a problem and change nothing", async () => {
		await tool.run("format.paragraph", { lineSpacing: "Multiple", at: 9.99 });
		const before = paragraphsNow();
		const calls: [string, Record<string, unknown>, string][] = [
			["paragraph.direction", {}, "direction"],
			["text.align-text", { position: "left" }, "position"],
			["paragraph.line-spacing", { lines: 1e9 }, "1.0, 1.5, 2.0, 2.5, 3.0"],
			["paragraph.line-spacing", {}, "lines"],
			["format.paragraph", { before: 2000 }, "Before must be from 0 to 1584 pt."],
			["format.paragraph", { beforeText: -1 }, "Before text must be from 0 to 4032 pt."],
			["format.paragraph", { by: Number.NaN }, "By"],
			["format.paragraph", { after: null }, "After"],
			["format.paragraph", { at: 10 }, "At must be from 0 to 9.99."],
			["format.paragraph", { lineSpacing: "Exactly", at: 1585 }, "At must be from 0 to 1584 pt."],
			["format.paragraph", { alignment: "Middle" }, "alignment"],
		];
		for (const [command, args, problem] of calls) {
			await expect(tool.run(command, args), command).rejects.toThrow(problem);
			expect(paragraphsNow()).toEqual(before);
		}
	});
});
