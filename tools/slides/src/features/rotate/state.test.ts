// @vitest-environment node
import { beforeEach, describe, expect, it } from "vitest";
import { createSession } from "../../headless.ts";
import { changeSlides, currentSlide, documentPackage } from "../../model/document.ts";
import { readPart, withPart } from "../../model/package.ts";
import { parseXml } from "../../model/parse-xml.ts";
import { childElements, findChild, withChildren } from "../../model/xml.ts";

let tool: ReturnType<typeof createSession>;

beforeEach(async () => {
	tool = createSession();
	await tool.run("file.new");
	await tool.run("object.select", { objects: ["Title 1"] });
});

const objects = () => tool.state().slides[0]?.objects ?? [];

function frameOf(object: ReturnType<typeof objects>[number] | undefined) {
	return [object?.left, object?.top, object?.width, object?.height].map((side) =>
		Math.round(side ?? Number.NaN),
	);
}

/** A group from 100,100, 200 x 100 pt, with a 50 x 50 pt shape turned 30 degrees at its top-left corner. */
const GROUP = `<p:grpSp xmlns:p="p" xmlns:a="a"><p:nvGrpSpPr><p:cNvPr id="8" name="Pair"/><p:cNvGrpSpPr/><p:nvPr/></p:nvGrpSpPr>
<p:grpSpPr><a:xfrm><a:off x="1270000" y="1270000"/><a:ext cx="2540000" cy="1270000"/><a:chOff x="0" y="0"/><a:chExt cx="2540000" cy="1270000"/></a:xfrm></p:grpSpPr>
<p:sp><p:nvSpPr><p:cNvPr id="9" name="Part"/><p:cNvSpPr/><p:nvPr/></p:nvSpPr><p:spPr><a:xfrm rot="1800000"><a:off x="0" y="0"/><a:ext cx="635000" cy="635000"/></a:xfrm><a:prstGeom prst="rect"/></p:spPr></p:sp></p:grpSp>`;

/** Puts the group on the current slide. */
function addGroup(): void {
	const [pack, slide] = [documentPackage(), currentSlide()];
	if (pack === null || slide === undefined) throw new Error("No slide is open");
	const root = readPart(pack, slide.path);
	const tree = findChild(root, "p:cSld/p:spTree");
	if (tree === undefined) throw new Error("The slide holds no shapes");
	const filled = withChildren(tree, [...tree.children, parseXml(new TextEncoder().encode(GROUP))]);
	const content = childElements(root).map((each) =>
		each.name === "p:cSld" ? withChildren(each, [filled]) : each,
	);
	changeSlides(withPart(pack, slide.path, withChildren(root, content)));
}

const part = () => objects().at(-1)?.children[0];

describe("the rotate commands", () => {
	it("turns and flips a placeholder in the place its layout gives it, and keeps that in the file", async () => {
		const before = frameOf(objects()[0]);
		await tool.run("arrange.rotate-right");
		await tool.run("object.rotate-step", { direction: "left" });
		await tool.run("arrange.flip-horizontal");
		expect(objects()[0]).toMatchObject({ rotation: 285, flipH: true, flipV: false });
		await tool.open([await tool.save()]);
		expect(objects()[0]).toMatchObject({ rotation: 285, flipH: true, flipV: false });
		expect(frameOf(objects()[0])).toEqual(before);
	});

	it("mirrors what a flipped group holds, and turns it the way it is seen", async () => {
		addGroup();
		await tool.run("object.select", { objects: ["Pair"] });
		await tool.run("arrange.flip-horizontal");
		expect(frameOf(part())).toEqual([250, 100, 50, 50]);
		expect(part()).toMatchObject({ rotation: 330, flipH: true });
		await tool.run("object.select", { objects: ["Part"] });
		await tool.run("object.rotate-step", { direction: "right" });
		expect(part()?.rotation).toBe(345);
		await tool.run("object.size", { rotation: 20 });
		expect(part()?.rotation).toBe(20);
	});

	it("drags the handle of an object in a turned group from where the slide shows it", async () => {
		addGroup();
		await tool.run("object.select", { objects: ["Pair"] });
		await tool.run("arrange.rotate-right");
		await tool.run("object.select", { objects: ["Part"] });
		// Part's centre, 75 pt left of and 25 pt above the group's, lies above and right of it now.
		await tool.run("object.rotate-drag", { toX: 225, toY: 200 });
		expect(part()?.rotation).toBeCloseTo(90);
	});

	it("answers bad arguments with a problem and changes nothing", async () => {
		const { problem: _, ...before } = tool.state();
		const calls: [string, Record<string, unknown>][] = [
			["object.rotate-drag", { toX: 1 }],
			["object.rotate-drag", { toX: "1", toY: 1 }],
			["object.rotate-drag", { toX: 1, toY: 1, shift: "yes" }],
			["object.rotate-step", {}],
			["object.rotate-step", { direction: "up" }],
			["object.size", {}],
			["object.size", { rotation: Number.POSITIVE_INFINITY }],
		];
		for (const [command, args] of calls) {
			await expect(tool.run(command, args), JSON.stringify(args)).rejects.toThrow();
			const { problem, ...after } = tool.state();
			expect(problem, command).toBeTruthy();
			expect(after).toEqual(before);
		}
	});
});
