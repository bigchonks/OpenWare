// @vitest-environment node
import { beforeEach, describe, expect, it } from "vitest";
import { createSession } from "../../headless.ts";

let tool: ReturnType<typeof createSession>;

const names = () => tool.state().slides.map((slide) => slide.name);
const selected = () => tool.state().selection.slides;

/** A presentation of four slides titled A to D, with A current. */
beforeEach(async () => {
	tool = createSession();
	await tool.run("file.new");
	for (const [index, title] of ["A", "B", "C", "D"].entries()) {
		if (index > 0) await tool.run("slide.new", { layout: "Title Only" });
		await tool.run("text.edit", { object: "Title 1" });
		await tool.run("text.type", { text: title });
	}
	await tool.run("slide.select", { slide: 1 });
});

async function selectSlides(...positions: number[]): Promise<void> {
	const [first, ...others] = positions;
	await tool.run("slide.select", { slide: first });
	for (const slide of others) await tool.run("slide.select", { slide, mode: "toggle" });
}

describe("the slide commands", () => {
	it("moves several slides, and stops at the ends", async () => {
		await selectSlides(2, 4);
		await tool.run("slide.move-up");
		expect(names()).toEqual(["B", "A", "D", "C"]);
		await tool.run("slide.move-to-end");
		expect(names()).toEqual(["A", "C", "B", "D"]);
		expect(selected()).toEqual([3, 4]);
		await tool.run("slide.move-down");
		expect(names()).toEqual(["A", "C", "B", "D"]);
		await tool.run("slide.move", { to: 2 });
		expect(names()).toEqual(["A", "B", "D", "C"]);
		expect(tool.state().current).toBe(3);
	});

	it("copies slides apart from their originals, and saves both", async () => {
		await selectSlides(1, 3);
		await tool.run("slide.duplicate");
		expect(names()).toEqual(["A", "B", "C", "A", "C", "D"]);
		expect(selected()).toEqual([4, 5]);
		expect(tool.state().current).toBe(4);
		await tool.run("text.edit", { object: "Title 1" });
		await tool.run("text.type", { text: "2" });
		expect(names()).toEqual(["A", "B", "C", "A2", "C", "D"]);
		const before = tool.state().slides;
		await tool.open([await tool.save()]);
		expect(tool.state().slides).toEqual(before);
	});

	it("goes to the slide after the deleted ones, or the one before", async () => {
		await selectSlides(1, 3);
		await tool.run("slide.delete");
		expect(names()).toEqual(["B", "D"]);
		expect(tool.state().current).toBe(2);
		await tool.run("slide.delete");
		expect(tool.state().current).toBe(1);
		await tool.run("slide.delete");
		expect(tool.state().current).toBeNull();
		expect(tool.state().disabled).toContain("slide.delete");
		await tool.run("slide.new");
		expect(tool.state().slides.map((slide) => slide.layout)).toEqual(["Title Slide"]);
	});

	it("hides the selected slides as the current one is not", async () => {
		await tool.run("slide.hide", { on: true });
		await selectSlides(1, 2);
		await tool.run("slide.hide");
		await tool.run("slide.hide");
		const hidden = () => tool.state().slides.map((slide) => slide.hidden);
		expect(hidden()).toEqual([false, false, false, false]);
		await tool.run("slide.hide", { on: true });
		expect(hidden()).toEqual([true, true, false, false]);
	});

	it("answers bad arguments with a problem and changes nothing", async () => {
		const calls: [string, Record<string, unknown>][] = [
			["slide.move", {}],
			["slide.move", { to: 0 }],
			["slide.move", { to: 5 }],
			["slide.move", { to: 1e9, copy: true }],
			["slide.move", { to: 1, copy: "yes" }],
			["slide.hide", { on: 1 }],
		];
		const before = names();
		for (const [command, args] of calls) {
			await expect(tool.run(command, args), command).rejects.toThrow();
			expect(names()).toEqual(before);
		}
	});
});
