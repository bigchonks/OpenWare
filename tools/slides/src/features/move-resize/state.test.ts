// @vitest-environment node
import { beforeEach, describe, expect, it } from "vitest";
import { createSession } from "../../headless.ts";
import { changeSlides, currentSlide, documentPackage } from "../../model/document.ts";
import { readPart, withPart } from "../../model/package.ts";
import { parseXml } from "../../model/parse-xml.ts";
import { findChild, replaceElement, withChildren } from "../../model/xml.ts";
import { backmostDrop, handlePoint } from "./state.ts";

let tool: ReturnType<typeof createSession>;

/** A rectangle of `width` x `height` pt at `left`,`top`, turned by 60,000ths of a degree. */
const shape = (id: number, name: string, [left, top, width, height]: number[], turn = 0) =>
	`<p:sp><p:nvSpPr><p:cNvPr id="${id}" name="${name}"/><p:cNvSpPr/><p:nvPr/></p:nvSpPr><p:spPr><a:xfrm rot="${turn}"><a:off x="${(left ?? 0) * 12_700}" y="${(top ?? 0) * 12_700}"/><a:ext cx="${(width ?? 0) * 12_700}" cy="${(height ?? 0) * 12_700}"/></a:xfrm><a:prstGeom prst="rect"/></p:spPr></p:sp>`;

const connector = `<p:cxnSp><p:nvCxnSpPr><p:cNvPr id="30" name="Link"/><p:cNvCxnSpPr><a:stCxn id="20" idx="3"/><a:endCxn id="21" idx="1"/></p:cNvCxnSpPr><p:nvPr/></p:nvCxnSpPr><p:spPr><a:xfrm><a:off x="1270000" y="5080000"/><a:ext cx="2540000" cy="0"/></a:xfrm><a:prstGeom prst="line"/></p:spPr></p:cxnSp>`;

/** Two shapes, one upright; a line glued to them; and a group drawn twice its own size, at 500,100, with two shapes. */
const TREE = `<p:spTree xmlns:p="p" xmlns:a="a"><p:nvGrpSpPr/><p:grpSpPr/>
${shape(20, "Flat", [100, 100, 100, 50])}${shape(21, "Upright", [100, 250, 100, 50], 5_400_000)}${connector}
<p:grpSp><p:nvGrpSpPr><p:cNvPr id="8" name="Pair"/><p:cNvGrpSpPr/><p:nvPr/></p:nvGrpSpPr>
<p:grpSpPr><a:xfrm><a:off x="6350000" y="1270000"/><a:ext cx="5080000" cy="2540000"/><a:chOff x="0" y="0"/><a:chExt cx="2540000" cy="1270000"/></a:xfrm></p:grpSpPr>
${shape(9, "Part", [0, 0, 50, 50])}${shape(10, "Other", [100, 0, 100, 100])}</p:grpSp></p:spTree>`;

function fillSlide(): void {
	const [pack, slide] = [documentPackage(), currentSlide()];
	if (pack === null || slide === undefined) throw new Error("No slide is open");
	const root = readPart(pack, slide.path);
	const tree = findChild(root, "p:cSld/p:spTree");
	if (tree === undefined) throw new Error("The slide holds no shapes");
	const { children } = parseXml(new TextEncoder().encode(TREE));
	const changed = replaceElement(root, tree, withChildren(tree, children));
	changeSlides(withPart(pack, slide.path, changed));
}

beforeEach(async () => {
	tool = createSession();
	await tool.run("file.new");
	fillSlide();
});

const objects = () => tool.state().slides[0]?.objects ?? [];
const everyObject = () => objects().flatMap((object) => [object, ...object.children]);
const select = (...names: string[]) => tool.run("object.select", { objects: names });

function frameOf(name: string): number[] {
	const object = everyObject().find((each) => each.name === name);
	return [object?.left, object?.top, object?.width, object?.height].map(
		(side) => Math.round((side ?? Number.NaN) * 100) / 100,
	);
}

describe("object.drag", () => {
	it("selects what it starts on alone, a line beside which it is pressed too", async () => {
		await select("Flat");
		await tool.run("object.drag", { x: 200, y: 403, toX: 230, toY: 443, alt: true });
		expect(tool.state().selection.objects).toEqual(["Link"]);
		expect(frameOf("Link")).toEqual([130, 440, 200, 0]);
		expect(frameOf("Flat")).toEqual([100, 100, 100, 50]);
	});

	it("changes nothing from an empty part of the slide, or without a move", async () => {
		await select("Flat");
		const before = tool.state();
		await tool.run("object.drag", { x: 20, y: 20, toX: 90, toY: 90 });
		await tool.run("object.drag", { x: 110, y: 110, toX: 110, toY: 110, ctrl: true });
		expect(tool.state()).toEqual(before);
	});

	it("moves an object in a group with the others in it as guides", async () => {
		await select("Part");
		// Its left edge ends 3 pt from the other's, which is at 700.
		await tool.run("object.drag", { x: 520, y: 120, toX: 717, toY: 180 });
		expect(frameOf("Part")).toEqual([700, 160, 100, 100]);
	});

	it("copies with Ctrl, in the group that holds the object", async () => {
		await select("Part");
		await tool.run("object.drag", { x: 520, y: 120, toX: 520, toY: 160, ctrl: true, alt: true });
		const [copy = ""] = tool.state().selection.objects;
		expect(copy).toMatch(/^Rectangle \d+$/);
		expect(
			objects()
				.at(-1)
				?.children.map(({ name }) => name),
		).toEqual(["Part", "Other", copy]);
		expect(frameOf(copy)).toEqual([500, 140, 100, 100]);
		expect(frameOf("Part")).toEqual([500, 100, 100, 100]);
	});

	it("glues a copied line to the copies made with it alone", async () => {
		await select("Flat", "Link");
		await tool.run("object.drag", { x: 150, y: 125, toX: 150, toY: 145, ctrl: true, alt: true });
		const names = tool.state().selection.objects;
		expect(names).toHaveLength(2);
		const copy = currentSlide()?.objects.find(({ name }) => name === names[1]);
		const glued = findChild(copy?.source, "p:nvCxnSpPr/p:cNvCxnSpPr");
		const shapeCopy = currentSlide()?.objects.find(({ name }) => name === names[0]);
		const id = findChild(shapeCopy?.source, "p:nvSpPr/p:cNvPr")?.attributes.id;
		expect(findChild(glued, "a:stCxn")?.attributes.id).toBe(id);
		expect(findChild(glued, "a:endCxn")).toBeUndefined();
	});
});

describe("object.resize", () => {
	it("keeps the opposite side of a turned object where the slide shows it", async () => {
		await select("Upright");
		// Drawn from 125,225 to 175,325, its own right side faces down.
		await tool.run("object.resize", { handle: "right", toX: 150, toY: 385 });
		// 160 pt long now, drawn from 225 to 385 about 150,305.
		expect(frameOf("Upright")).toEqual([70, 280, 160, 50]);
	});

	it("changes several objects in the same proportion, by the handle of any", async () => {
		await select("Flat", "Part");
		const drop = { handle: "right", to: { x: 550, y: 150 }, shift: false, ctrl: false } as const;
		const { to } = backmostDrop("Part", drop);
		expect(to.x).toBeCloseTo(150);
		await tool.run("object.resize", { handle: "right", toX: to.x, toY: to.y });
		expect(frameOf("Flat")).toEqual([100, 100, 50, 50]);
		expect(frameOf("Part")).toEqual([500, 100, 50, 100]);
	});

	it("gives a level line a height", async () => {
		await select("Link");
		await tool.run("object.resize", { handle: "bottom-right", toX: 350, toY: 460 });
		expect(frameOf("Link")).toEqual([100, 400, 250, 60]);
	});

	it("scales what a group holds", async () => {
		await select("Pair");
		await tool.run("object.resize", { handle: "left", toX: 700, toY: 200 });
		expect(frameOf("Pair")).toEqual([700, 100, 200, 200]);
		expect(frameOf("Other")).toEqual([800, 100, 100, 200]);
	});

	it("knows where the handles of a turned object are", () => {
		const { x, y } = handlePoint("Upright", "top-left");
		expect([x, y].map(Math.round)).toEqual([175, 225]);
	});
});

describe("text boxes", () => {
	it("wrap at the width they are given, and follow the height of their text", async () => {
		await tool.run("shape.draw", { shape: "Text Box", x: 300, y: 300 });
		const name = tool.state().selection.editing ?? "";
		await tool.run("text.type", { text: "Several words that take more than a line" });
		const [left = 0, top = 0, width = 0, height = 0] = frameOf(name);
		await tool.run("select.none");
		await tool.run("object.resize", { handle: "right", toX: left + width / 2, toY: top });
		const [, , narrow = 0, tall = 0] = frameOf(name);
		expect(narrow).toBeCloseTo(width / 2, 0);
		expect(tall).toBeGreaterThan(height * 1.4);
	});
});

describe("bad arguments", () => {
	it("meet a problem and change nothing", async () => {
		await select("Flat");
		const { problem: _, ...before } = tool.state();
		const calls: [string, Record<string, unknown>][] = [
			["object.drag", { x: 110, y: 110, toX: 1 }],
			["object.drag", { x: 110, y: 110, toX: 1e308, toY: 1 }],
			["object.drag", { x: 110, y: 110, toX: 1, toY: 1, ctrl: "yes" }],
			["object.nudge", {}],
			["object.nudge", { direction: "up", fine: 1 }],
			["object.resize", { handle: "middle", toX: 1, toY: 1 }],
			["object.resize", { handle: "left", toX: null, toY: 1 }],
			["object.resize-key", { direction: "sideways" }],
		];
		for (const [command, args] of calls) {
			await expect(tool.run(command, args), JSON.stringify(args)).rejects.toThrow();
			const { problem, ...after } = tool.state();
			expect(problem, command).toBeTruthy();
			expect(after).toEqual(before);
		}
	});
});
