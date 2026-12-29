// @vitest-environment node
import { beforeEach, describe, expect, it } from "vitest";
import { createSession } from "../../headless.ts";
import { changeSlides, currentSlide, documentPackage } from "../../model/document.ts";
import { readPart, withPart } from "../../model/package.ts";
import { parseXml } from "../../model/parse-xml.ts";
import { findChild, replaceElement, withChildren } from "../../model/xml.ts";

let tool: ReturnType<typeof createSession>;

const shape = (id: number, name: string) =>
	`<p:sp><p:nvSpPr><p:cNvPr id="${id}" name="${name}"/><p:cNvSpPr/><p:nvPr/></p:nvSpPr><p:spPr/></p:sp>`;

/** Two shapes of one name, one that another program wrote with a fallback, and a group of two. */
const TREE = `<p:spTree xmlns:p="p" xmlns:a="a" xmlns:mc="mc"><p:nvGrpSpPr/><p:grpSpPr/>
${shape(2, "Twin")}${shape(3, "Twin")}
<mc:AlternateContent><mc:Choice Requires="p14">${shape(4, "Offered")}</mc:Choice><mc:Fallback>${shape(4, "Offered")}</mc:Fallback></mc:AlternateContent>
<p:grpSp><p:nvGrpSpPr><p:cNvPr id="5" name="Pair"/><p:cNvGrpSpPr/><p:nvPr/></p:nvGrpSpPr><p:grpSpPr/>${shape(6, "Left")}${shape(7, "Right")}</p:grpSp>
<p:extLst/></p:spTree>`;

/** Puts the shapes of `TREE` on the current slide in place of its own. */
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
const names = () => objects().map(({ name }) => name);
const select = (...chosen: string[]) => tool.run("object.select", { objects: chosen });

describe("the order commands", () => {
	it("moves an object that has a fallback, and keeps the order in the file", async () => {
		await select("Offered");
		await tool.run("arrange.send-to-back");
		expect(names()).toEqual(["Offered", "Twin", "Twin (2)", "Pair"]);
		await tool.open([await tool.save()]);
		expect(names()).toEqual(["Offered", "Twin", "Twin (2)", "Pair"]);
	});

	it("moves an object of a group inside its group", async () => {
		await select("Left");
		await tool.run("arrange.bring-to-front");
		expect(names()).toEqual(["Twin", "Twin (2)", "Offered", "Pair"]);
		expect(objects()[3]?.children.map(({ name }) => name)).toEqual(["Right", "Left"]);
	});

	it("keeps an object selected that shares its name with one it moves past", async () => {
		await select("Twin");
		await tool.run("arrange.bring-forward");
		expect(tool.state().selection.objects).toEqual(["Twin (2)"]);
		await tool.run("arrange.bring-forward");
		expect(names()).toEqual(["Twin", "Offered", "Twin (2)", "Pair"]);
	});

	it("changes nothing while nothing is selected or can move", async () => {
		const pack = documentPackage();
		expect(tool.state().disabled).toContain("arrange.bring-forward");
		await tool.run("arrange.send-to-back");
		await select("Pair");
		await tool.run("arrange.bring-forward");
		expect(documentPackage()).toBe(pack);
		expect(tool.state().disabled).not.toContain("arrange.bring-forward");
	});
});
