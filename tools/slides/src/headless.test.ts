// @vitest-environment node
import { createFakePlatform } from "@openware/tool-sdk/testing";
import { describe, expect, it } from "vitest";
import { createSession } from "./headless.ts";

async function newPresentation() {
	const tool = await createSession();
	await tool.run("file.new");
	return tool;
}

describe("createSession", () => {
	it("opens what it saved, with slides of every layout", async () => {
		const tool = await newPresentation();
		const layouts = tool.state().presentation.masters[0]?.layouts.map((layout) => layout.name);
		for (const layout of layouts ?? []) await tool.run("slide.new", { layout });
		const before = tool.state();
		const file = await tool.save();
		expect(file.name).toBe("Presentation1.pptx");
		await tool.open([file]);
		expect(tool.state().slides).toEqual(before.slides);
		expect(tool.state().slides).toHaveLength(12);
		expect(tool.state().presentation.masters).toEqual(before.presentation.masters);
	});

	it("numbers new presentations and asks before it drops changes", async () => {
		const tool = await newPresentation();
		await tool.run("slide.new");
		await expect(tool.run("file.new")).rejects.toThrow("Presentation1");
		expect(tool.state().problem).toBeNull();
		await tool.run("file.new", { unsaved: "cancel" });
		expect(tool.state().slides).toHaveLength(2);
		await tool.run("file.new", { unsaved: "discard" });
		expect(tool.state().presentation.name).toBe("Presentation2");
	});

	it("gives a session its own presentation back after another one was started", async () => {
		const device = () =>
			createFakePlatform({ capabilities: ["session.state", "storage.scratch"] }).openware;
		const first = await createSession(device());
		await first.run("file.new");
		await first.run("slide.new");
		const second = await createSession(device());
		await second.run("file.new");
		await second.run("shape.draw", { shape: "Oval", x: 10, y: 10 });
		await Promise.all([first.run("slide.new"), first.run("slide.new")]);
		expect(first.state().slides).toHaveLength(4);
		await second.run("slide.new");
		expect(second.state().slides).toHaveLength(2);
		expect(second.state().slides[0]?.objects.at(-1)?.name).toBe("Oval 3");
	});

	it("answers bad arguments with a problem and changes nothing", async () => {
		const tool = await newPresentation();
		const { problem: _, ...before } = tool.state();
		const calls: [string, Record<string, unknown>][] = [
			["file.new", { unsaved: 1e9 }],
			["slide.select", {}],
			["slide.select", { slide: 1e9 }],
			["slide.select", { slide: 1, mode: null }],
			["slide.new", { layout: null }],
			["slide.new", { layout: "Nowhere" }],
			["dialog.settings", { command: "slide.new" }],
		];
		for (const [command, args] of calls) {
			await expect(tool.run(command, args), command).rejects.toThrow();
			const { problem, ...after } = tool.state();
			expect(problem, command).toBeTruthy();
			expect(after).toEqual(before);
		}
	});
});
