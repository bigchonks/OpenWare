// @vitest-environment node
import { beforeEach, describe, expect, it } from "vitest";
import { createSession } from "../../headless.ts";
import { changeSlides, currentSlide, documentPackage } from "../../model/document.ts";
import { readPart, withPart } from "../../model/package.ts";
import { parseXml } from "../../model/parse-xml.ts";
import { centreOf, turnPoint } from "../../model/turn-point.ts";
import { findChild, replaceElement, withChildren } from "../../model/xml.ts";

let tool: ReturnType<typeof createSession>;

/** A shape of `width` x 100 units of 12,700 at `left`,0, turned by 60,000ths of a degree. */
const shape = (name: string, [left, width]: [number, number], turn = 0) =>
	`<p:sp><p:nvSpPr><p:cNvPr id="${left + 20}" name="${name}"/><p:cNvSpPr/><p:nvPr/></p:nvSpPr><p:spPr><a:xfrm rot="${turn}"><a:off x="${left * 12_700}" y="0"/><a:ext cx="${width * 12_700}" cy="1270000"/></a:xfrm><a:prstGeom prst="rect"/></p:spPr></p:sp>`;

/** A bar turned upright, and a group drawn twice its own size, flipped and turned a quarter, with two shapes. */
const TREE = `<p:spTree xmlns:p="p" xmlns:a="a"><p:nvGrpSpPr/><p:grpSpPr/>
${shape("Bar", [300, 200], 5_400_000)}
<p:grpSp><p:nvGrpSpPr><p:cNvPr id="8" name="Pair"/><p:cNvGrpSpPr/><p:nvPr/></p:nvGrpSpPr>
<p:grpSpPr><a:xfrm rot="5400000" flipH="1"><a:off x="2540000" y="2540000"/><a:ext cx="5080000" cy="2540000"/><a:chOff x="0" y="0"/><a:chExt cx="2540000" cy="1270000"/></a:xfrm></p:grpSpPr>
${shape("Part", [0, 50])}${shape("Other", [100, 100])}</p:grpSp></p:spTree>`;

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
});

const objects = () => tool.state().slides[0]?.objects ?? [];
const select = (...names: string[]) => tool.run("object.select", { objects: names });

describe("the align commands", () => {
	it("moves a placeholder from the place its layout gives it", async () => {
		const [title] = objects();
		await select("Title 1");
		await tool.run("arrange.align-bottom");
		expect(objects()[0]).toMatchObject({ left: title?.left, width: title?.width });
		expect((objects()[0]?.top ?? 0) + (title?.height ?? 0)).toBeCloseTo(540);
	});

	it("lines up a turned object by the edges it is drawn with", async () => {
		fillSlide();
		await select("Bar");
		await tool.run("arrange.align-left");
		// Upright, it is 100 pt wide about the centre of its 200 pt wide frame.
		expect(objects()[0]?.left).toBeCloseTo(-50);
		expect(objects()[0]?.top).toBeCloseTo(0);
	});

	it("moves an object in a turned, flipped and scaled group as the slide shows it", async () => {
		fillSlide();
		await select("Part");
		await tool.run("arrange.align-top");
		await tool.run("arrange.align-left");
		const [, pair] = objects();
		const [part, other] = pair?.children ?? [];
		if (pair === undefined || part === undefined || other === undefined)
			throw new Error("No group");
		expect(part).toMatchObject({ width: 100, height: 200 });
		// The group's quarter turn lays the part on its side: 200 pt across the slide and 100 pt down it.
		const drawn = turnPoint(centreOf(part), centreOf(pair), pair.rotation);
		expect(drawn.x).toBeCloseTo(100);
		expect(drawn.y).toBeCloseTo(50);
		// The group's frame follows, and leaves the other object where it was drawn.
		const still = turnPoint(centreOf(other), centreOf(pair), pair.rotation);
		expect(still.x).toBeCloseTo(400);
		expect(still.y).toBeCloseTo(200);
	});

	it("moves what a selected group holds once, with the group", async () => {
		fillSlide();
		await select("Pair", "Part");
		expect(tool.state().alignTo).toBe("slide");
		await tool.run("arrange.align-centre");
		await tool.run("arrange.align-middle");
		expect(objects()[1]).toMatchObject({ left: 280, top: 170, width: 400, height: 200 });
	});

	it("keeps the choice for later selections, until the other is chosen", async () => {
		fillSlide();
		await select("Bar", "Pair");
		await tool.run("arrange.align-selected");
		await select("Bar");
		expect(tool.state().alignTo).toBe("slide");
		expect(tool.state().disabled).not.toContain("arrange.distribute-horizontally");
		await select("Bar", "Pair");
		expect(tool.state().alignTo).toBe("selected");
		await tool.run("arrange.align-to-slide");
		expect(tool.state().alignTo).toBe("slide");
	});

	it("does nothing while no object is selected", async () => {
		await tool.run("select.none");
		const before = tool.state();
		expect(before.disabled).toEqual(
			expect.arrayContaining(["arrange.align-left", "arrange.align-to-slide"]),
		);
		await tool.run("arrange.align-left");
		expect(tool.state()).toEqual(before);
	});
});
