// @vitest-environment node
import { beforeEach, describe, expect, it } from "vitest";
import { createSession } from "../../headless.ts";
import { changeSlides, documentPackage } from "../../model/document.ts";
import { guidesOf } from "../../model/drawing-guides.ts";
import { readPart, withPart } from "../../model/package.ts";
import { parseXml } from "../../model/parse-xml.ts";
import { mainPart } from "../../model/presentation.ts";
import { withViewProperties } from "../../model/view.ts";
import { withChildren } from "../../model/xml.ts";

let tool: ReturnType<typeof createSession>;

beforeEach(async () => {
	tool = createSession();
	await tool.run("file.new");
});

const guides = () => tool.state().presentation.drawingGuides;
const vertical = (position: number) => ({ orientation: "vertical", position });
const horizontal = (position: number) => ({ orientation: "horizontal", position });
const lastObject = () => tool.state().slides[0]?.objects.at(-1);

function openPack() {
	const pack = documentPackage();
	if (pack === null) throw new Error("No presentation is open");
	return pack;
}

const xml = (text: string) => parseXml(new TextEncoder().encode(text));

describe("the drawing guides", () => {
	it("are steps of the undo history, and stay in the file", async () => {
		await tool.run("view.guides");
		await tool.run("view.add-guide", { orientation: "horizontal", at: 100.06 });
		expect(guides()).toEqual([vertical(480), horizontal(270), horizontal(100)]);
		await tool.run("edit.undo");
		expect(guides()).toEqual([vertical(480), horizontal(270)]);
		await tool.run("edit.redo");
		await tool.open([await tool.save()]);
		expect(guides()).toEqual([vertical(480), horizontal(270), horizontal(100)]);
		expect(tool.state().guides).toBe(true);
	});

	it("go when they are moved off the slide, and come back at its centre once all are gone", async () => {
		await tool.run("view.guides", { on: true });
		await tool.run("view.move-guide", { orientation: "vertical", from: 480, to: 961 });
		await tool.run("view.delete-guide", { orientation: "horizontal", at: 270 });
		expect(guides()).toEqual([]);
		expect(tool.state().guides).toBe(false);
		await tool.run("view.guides");
		expect(guides()).toHaveLength(2);
	});

	it("are read from the list that PowerPoint keeps, which goes once they change", async () => {
		const extension = xml(
			'<p:extLst xmlns:p="p"><p:ext uri="{EFAFB233-063F-42B5-8137-9DF3F51BA10A}"><p15:sldGuideLst xmlns:p15="p15"><p15:guide id="1" orient="horz" pos="800"/><p15:guide id="2" pos="1600"/></p15:sldGuideLst></p:ext></p:extLst>',
		);
		const [pack, path] = [openPack(), mainPart(openPack())];
		const root = readPart(pack, path);
		changeSlides(withPart(pack, path, withChildren(root, [...root.children, extension])));
		expect(guides()).toEqual([horizontal(100), vertical(200)]);
		await tool.run("view.add-guide", { orientation: "vertical" });
		expect(guides()).toEqual([horizontal(100), vertical(200), vertical(480)]);
	});

	it("are no more than a slide can show, in a file that claims more", () => {
		const list = xml(
			`<p:slideViewPr xmlns:p="p"><p:cSldViewPr><p:guideLst>${'<p:guide pos="x"/>'.repeat(5000)}</p:guideLst></p:cSldViewPr></p:slideViewPr>`,
		);
		const pack = withViewProperties(openPack(), (root) => withChildren(root, [list]));
		expect(guidesOf(pack).guides).toHaveLength(100);
	});

	it("answer bad arguments with a problem and change nothing", async () => {
		await tool.run("view.guides", { on: true });
		const { problem: _, ...before } = tool.state();
		const calls: [string, Record<string, unknown>][] = [
			["view.guides", { on: "yes" }],
			["view.add-guide", {}],
			["view.add-guide", { orientation: "slanted" }],
			["view.add-guide", { orientation: "vertical", at: 961 }],
			["view.move-guide", { orientation: "vertical", from: 100, to: 200 }],
			["view.move-guide", { orientation: "vertical", from: 480 }],
			["view.delete-guide", { orientation: "vertical", at: Number.NaN }],
			["view.grid-settings", { customSpacing: 0 }],
			["view.grid-settings", { customSpacing: 1e300 }],
			["view.grid-settings", { spacing: "7 cm" }],
		];
		for (const [command, args] of calls) {
			await expect(tool.run(command, args), JSON.stringify(args)).rejects.toThrow();
			const { problem, ...after } = tool.state();
			expect(problem, command).toBeTruthy();
			expect(after).toEqual(before);
		}
	});
});

describe("the grid", () => {
	const snapTo = (customSpacing: number) =>
		tool.run("view.grid-settings", { snapToGrid: true, customSpacing });
	const draw = (args = {}) =>
		tool.run("shape.draw", { shape: "Oval", x: 47, y: 52, toX: 153, toY: 98, ...args });

	it("takes the corners of what is moved and resized, but not with Alt", async () => {
		await draw();
		await snapTo(50);
		await tool.run("object.drag", { x: 100, y: 75, toX: 170, toY: 75, alt: true });
		expect(lastObject()).toMatchObject({ left: 117, top: 52 });
		await tool.run("object.drag", { x: 170, y: 75, toX: 180, toY: 75 });
		expect(lastObject()).toMatchObject({ left: 150, top: 50, width: 106 });
		await tool.run("object.resize", { handle: "bottom-right", toX: 260, toY: 140 });
		expect(lastObject()).toMatchObject({ left: 150, top: 50, width: 100, height: 100 });
	});

	it("leaves a shape drawn with Alt where it is drawn, and draws a small drag as a click", async () => {
		await snapTo(50);
		await draw({ alt: true });
		expect(lastObject()).toMatchObject({ left: 47, top: 52, width: 106, height: 46 });
		await draw({ toX: 55, toY: 55 });
		expect(lastObject()).toMatchObject({ left: 50, top: 50, width: 72, height: 72 });
	});

	it("keeps an end of a line on the connection point that it is drawn near", async () => {
		await draw({ x: 200, y: 200, toX: 300, toY: 280 });
		await snapTo(50);
		await tool.run("shape.draw", { shape: "Line", x: 301, y: 241, toX: 410, toY: 160 });
		expect(lastObject()?.ends).toEqual({ start: { x: 300, y: 240 }, end: { x: 400, y: 150 } });
	});

	it("keeps its settings in the file, and those not given as they are", async () => {
		await snapTo(36);
		await tool.run("view.grid-settings", { smartGuides: false });
		await tool.open([await tool.save()]);
		const settings = await tool.run("dialog.settings", { command: "view.grid-settings" });
		expect(settings).toMatchObject({ snapToGrid: true, spacing: "Custom", customSpacing: 36 });
	});
});

it("shows no smart guides once they are off", async () => {
	await tool.run("shape.draw", { shape: "Oval", x: 100, y: 100, toX: 200, toY: 200 });
	await tool.run("view.grid-settings", { smartGuides: false });
	await tool.run("object.drag", { x: 150, y: 150, toX: 478, toY: 150 });
	expect(lastObject()).toMatchObject({ left: 428, top: 100 });
});

it("shows the rulers and the grid in Normal view alone", async () => {
	await tool.run("view.ruler");
	await tool.run("view.gridlines");
	await tool.run("view.outline");
	expect(tool.state()).toMatchObject({ ruler: false, gridlines: false });
	expect(tool.state().disabled).toEqual(expect.arrayContaining(["view.ruler", "view.gridlines"]));
	await tool.run("view.normal");
	expect(tool.state()).toMatchObject({ ruler: true, gridlines: true });
});
