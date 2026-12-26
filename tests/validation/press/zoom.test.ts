import { expect, test } from "vitest";
import {
	dialogSettings,
	expectSettings,
	makeChapters,
	makeDocument,
	numberAt,
	openFile,
	openFixture,
	type Press,
	problemAfter,
	random,
	saveDocx,
	setting,
} from "./support.ts";

const percent = (tool: Press) => tool.state().zoom.percent;

test("press.zoom.dialog", async () => {
	const values = random("press.zoom.dialog");
	const chosen = values.int(110, 300);
	const tool = await openFile(makeDocument(values).file);
	expect(tool.state().zoom).toMatchObject({ percent: 100, fit: "none" });
	await tool.run("view.zoom", { percent: chosen });
	expect(tool.state().zoom).toMatchObject({ percent: chosen, fit: "none" });
	expect(numberAt(setting(await saveDocx(tool), "w:zoom"), "w:percent")).toBe(chosen);
	const again = await openFile(await tool.save());
	expect(percent(again)).toBe(chosen);
});

test("press.zoom.steps", async () => {
	const values = random("press.zoom.steps");
	const tens = 10 * values.int(5, 20);
	const tool = await openFile(makeDocument(values).file);
	const start = tens + values.int(1, 9);
	const read: number[] = [];
	const press = async (command: string) => {
		await tool.run(command);
		read.push(percent(tool));
	};
	// Both ways start between two multiples of 10, where a step of 10 would miss the next one.
	await tool.run("view.zoom", { percent: start });
	await press("view.zoom-in");
	await tool.run("view.zoom", { percent: start });
	for (const command of ["view.zoom-out", "view.zoom-out", "view.zoom-100"]) await press(command);
	expect(read).toEqual([tens + 10, tens, tens - 10, 100]);
});

test("press.zoom.limits", async () => {
	const values = random("press.zoom.limits");
	const tool = await openFixture("report.docx");
	await tool.run("view.zoom", { percent: 500 });
	await tool.run("view.zoom-in");
	expect(percent(tool)).toBe(500);
	await tool.run("view.zoom", { percent: 10 });
	expect(percent(tool)).toBe(10);
	await tool.run("view.zoom-out");
	expect(percent(tool)).toBe(10);
	const beyond = values.int(501, 900);
	expect(await problemAfter(tool, () => tool.run("view.zoom", { percent: beyond }))).toBe(
		"The number must be between 10 and 500.",
	);
	expect(percent(tool)).toBe(10);
	const most = { across: 8, down: 4 };
	await tool.run("view.zoom", { fit: "many-pages", ...most });
	expect(tool.state().zoom).toMatchObject(most);
	for (const more of [{ across: 9 }, { down: 5 }]) {
		const args = { fit: "many-pages", ...most, ...more };
		await tool.run("view.zoom", args).catch(() => undefined);
		const { across, down } = tool.state().zoom;
		expect(across, "pages beside each other").toBeLessThanOrEqual(most.across);
		expect(down, "rows of pages").toBeLessThanOrEqual(most.down);
	}
});

test("press.zoom.fit", async () => {
	const values = random("press.zoom.fit");
	const tool = await openFile(makeChapters(values, values.int(3, 6)).file);
	await tool.run("view.page-width");
	expect(tool.state().zoom.fit).toBe("page-width");
	const width = percent(tool);
	await tool.run("view.one-page");
	expect(tool.state().zoom.fit).toBe("whole-page");
	const one = percent(tool);
	await tool.run("view.multiple-pages");
	expect(tool.state().zoom).toMatchObject({ fit: "many-pages", across: 2, down: 1 });
	expect(one).toBeLessThan(width);
	expect(percent(tool)).toBeLessThanOrEqual(one);
});

test("press.zoom.views", async () => {
	const values = random("press.zoom.views");
	const [print, web] = [values.int(110, 200), values.int(50, 90)];
	const tool = await openFile(makeDocument(values).file);
	await tool.run("view.zoom", { percent: print });
	await tool.run("view.web-layout");
	expect(percent(tool)).toBe(100);
	await tool.run("view.zoom", { percent: web });
	await tool.run("view.print-layout");
	expect(percent(tool)).toBe(print);
	await tool.run("view.web-layout");
	expect(percent(tool)).toBe(web);
	await tool.run("view.one-page");
	expect(tool.state().view).toBe("print-layout");
	expect(tool.state().zoom.fit).toBe("whole-page");
});

test("press.zoom.settings", async () => {
	const tool = await openFixture("report.docx");
	await expectSettings(tool, "press.zoom");
	expect((await dialogSettings(tool, "view.zoom", { percent: 75 })).percent).toBe(75);
});
