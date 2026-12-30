// @vitest-environment node
import { beforeEach, describe, expect, it } from "vitest";
import { createSession } from "../../headless.ts";
import { changeSlides, currentSlide, documentPackage } from "../../model/document.ts";
import { readPart, relateParts, withPart } from "../../model/package.ts";
import { parseXml } from "../../model/parse-xml.ts";
import { findChild, replaceElement, withChildren } from "../../model/xml.ts";

let tool: ReturnType<typeof createSession>;

const IMAGE = "ppt/media/image1.png";

/** The start of a PNG file, which gives its size. */
function png(width: number, height: number): Uint8Array {
	const bytes = new Uint8Array(24);
	bytes.set([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
	const view = new DataView(bytes.buffer);
	view.setUint32(16, width);
	view.setUint32(20, height);
	return bytes;
}

const shape = (id: number, name: string, left: number, more = "") =>
	`<p:sp><p:nvSpPr><p:cNvPr id="${id}" name="${name}">${more}</p:cNvPr><p:cNvSpPr/><p:nvPr/></p:nvSpPr><p:spPr><a:xfrm><a:off x="${left * 12_700}" y="1270000"/><a:ext cx="635000" cy="635000"/></a:xfrm><a:prstGeom prst="rect"/></p:spPr></p:sp>`;

const picture = `<p:pic><p:nvPicPr><p:cNvPr id="22" name="Photo"/><p:cNvPicPr/><p:nvPr/></p:nvPicPr><p:blipFill><a:blip r:embed="IMAGE"/></p:blipFill><p:spPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="635000" cy="635000"/></a:xfrm><a:prstGeom prst="rect"/></p:spPr></p:pic>`;

const connector = `<p:cxnSp><p:nvCxnSpPr><p:cNvPr id="30" name="Link"/><p:cNvCxnSpPr><a:stCxn id="20" idx="3"/></p:cNvCxnSpPr><p:nvPr/></p:nvCxnSpPr><p:spPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="12700" cy="0"/></a:xfrm></p:spPr></p:cxnSp>`;

/** A shape, a picture, a line glued to the shape, and a group drawn twice its own size, at 500,100, with two shapes. */
const TREE = `<p:spTree xmlns:p="p" xmlns:a="a" xmlns:r="r"><p:nvGrpSpPr/><p:grpSpPr/>
${shape(20, "Card", 100)}${picture}${connector}
<p:grpSp><p:nvGrpSpPr><p:cNvPr id="8" name="Pair"/><p:cNvGrpSpPr/><p:nvPr/></p:nvGrpSpPr>
<p:grpSpPr><a:xfrm><a:off x="6350000" y="1270000"/><a:ext cx="3810000" cy="1270000"/><a:chOff x="0" y="1270000"/><a:chExt cx="1905000" cy="635000"/></a:xfrm></p:grpSpPr>
${shape(9, "Part", 0)}${shape(10, "Other", 100)}</p:grpSp></p:spTree>`;

const effect = (id: number) =>
	`<p:par><p:cTn><p:childTnLst><p:set><p:cBhvr><p:tgtEl><p:spTgt spid="${id}"/></p:tgtEl></p:cBhvr></p:set></p:childTnLst></p:cTn></p:par>`;

const timing = (...ids: number[]) =>
	`<p:timing xmlns:p="p"><p:tnLst><p:par><p:cTn><p:childTnLst><p:seq><p:cTn><p:childTnLst>${ids.map(effect).join("")}</p:childTnLst></p:cTn></p:seq></p:childTnLst></p:cTn></p:par></p:tnLst><p:bldLst>${ids.map((id) => `<p:bldP spid="${id}"/>`).join("")}</p:bldLst></p:timing>`;

const parse = (xml: string) => parseXml(new TextEncoder().encode(xml));

function slideRoot() {
	const [pack, slide] = [documentPackage(), currentSlide()];
	if (pack === null || slide === undefined) throw new Error("No slide is open");
	return { pack, path: slide.path, root: readPart(pack, slide.path) };
}

/** Puts the objects of TREE on the current slide, with effects on those with `ids`. */
function fillSlide(...ids: number[]): void {
	const { pack, path, root } = slideRoot();
	const tree = findChild(root, "p:cSld/p:spTree");
	if (tree === undefined) throw new Error("The slide holds no shapes");
	const image = relateParts(withPart(pack, IMAGE, png(40, 40)), path, "image", IMAGE);
	const { children } = parse(TREE.replace("IMAGE", image.id));
	const filled = replaceElement(root, tree, withChildren(tree, children));
	const timed = ids.length === 0 ? [] : [parse(timing(...ids))];
	changeSlides(withPart(image.pack, path, withChildren(filled, [...filled.children, ...timed])));
}

beforeEach(async () => {
	tool = createSession();
	await tool.run("file.new");
	await tool.run("slide.new", { layout: "Blank" });
	fillSlide();
});

const objects = () => tool.state().slides[(tool.state().current ?? 1) - 1]?.objects ?? [];
const names = () => objects().map((object) => object.name);
const select = (...chosen: string[]) => tool.run("object.select", { objects: chosen });
const imagePaths = () =>
	[...(documentPackage()?.parts.keys() ?? [])].filter((path) => path.includes("media"));

describe("Copy and Paste", () => {
	it("bring a picture's image along to another slide, and share it", async () => {
		await select("Photo");
		await tool.run("edit.copy");
		await tool.run("slide.select", { slide: 1 });
		await tool.run("edit.paste");
		expect(names()).toContain("Photo");
		expect(imagePaths()).toEqual([IMAGE]);
		expect(currentSlide()?.objects.at(-1)?.image).toMatch(/^ppt\/media\/image\d+\.png$/);
	});

	it("bring a picture along to another presentation, also once it was cut", async () => {
		await select("Photo");
		await tool.run("edit.cut");
		expect(imagePaths()).toEqual([]);
		await tool.run("file.new", { unsaved: "discard" });
		expect(tool.state().slides).toHaveLength(1);
		await tool.run("edit.paste");
		expect(currentSlide()?.objects.at(-1)?.image).toMatch(/^ppt\/media\/image\d+\.png$/);
	});

	it("paste an object of a group where it was drawn, outside of the group", async () => {
		await select("Other");
		await tool.run("edit.copy");
		await tool.run("slide.new", { layout: "Blank" });
		await tool.run("edit.paste");
		const [pasted] = objects();
		expect(pasted).toMatchObject({ name: "Other", left: 700, top: 100, width: 100, height: 100 });
	});

	it("move a copy on for each one that lies there", async () => {
		await select("Card");
		await tool.run("edit.copy");
		await tool.run("edit.paste");
		await tool.run("edit.paste");
		const lefts = objects().filter(({ name }) => name.startsWith("Rectangle"));
		expect(lefts.map(({ left }) => Math.round(left * 100) / 100)).toEqual([111.67, 123.33]);
	});

	it("keep the paragraphs of copied text, and replace what is selected", async () => {
		await tool.run("slide.select", { slide: 1 });
		await tool.run("text.edit", { object: "Title 1" });
		await tool.run("text.type", { text: "One\nTwo" });
		await tool.run("text.select", { start: 1, end: 5 });
		await tool.run("edit.copy");
		await tool.run("text.select", { start: 0, end: 7 });
		await tool.run("edit.paste");
		const [title] = objects();
		const lines = title?.text?.paragraphs.map(({ runs }) => runs.map(({ text }) => text).join(""));
		expect(lines).toEqual(["ne", "T"]);
		expect(tool.state().selection.text).toEqual({ start: 4, end: 4 });
	});

	it("paste a large picture as large as the slide, and refuse a file of another kind", async () => {
		await tool.run("edit.paste", { files: [{ name: "a.png", bytes: png(4000, 1000) }] });
		expect(objects().at(-1)).toMatchObject({ kind: "picture", left: 0, width: 960, height: 240 });
		const count = objects().length;
		for (const bytes of [new Uint8Array(8), png(0, 0), png(1, 1).subarray(0, 12)]) {
			const pasted = tool.run("edit.paste", { files: [{ name: "b.txt", bytes }] });
			await expect(pasted).rejects.toThrow("b.txt");
		}
		expect(objects()).toHaveLength(count);
	});

	it("tell that there is nothing to paste", async () => {
		await expect(tool.run("edit.paste")).rejects.toThrow("Ctrl+V");
		await expect(tool.run("edit.paste", { text: "" })).rejects.toThrow("Ctrl+V");
	});
});

describe("Delete", () => {
	it("lets go of the connectors glued to an object, and of its animations", async () => {
		fillSlide(20, 22);
		await select("Card");
		await tool.run("edit.delete");
		const { root } = slideRoot();
		expect(JSON.stringify(root)).not.toContain("a:stCxn");
		expect(JSON.stringify(findChild(root, "p:timing"))).not.toContain('"spid":"20"');
		expect(JSON.stringify(findChild(root, "p:timing"))).toContain('"spid":"22"');
		await select("Photo");
		await tool.run("edit.delete");
		expect(findChild(slideRoot().root, "p:timing")).toBeUndefined();
	});

	it("fits a group to what it still holds, and removes it with the last of it", async () => {
		await select("Part");
		await tool.run("edit.delete");
		const group = objects().find(({ name }) => name === "Pair");
		expect(group).toMatchObject({ left: 700, top: 100, width: 100, height: 100 });
		await select("Other");
		await tool.run("edit.delete");
		expect(names()).not.toContain("Pair");
	});
});
