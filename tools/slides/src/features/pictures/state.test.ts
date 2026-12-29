// @vitest-environment node
import { beforeEach, describe, expect, it } from "vitest";
import { createSession } from "../../headless.ts";
import { changeSlides, currentSlide, documentPackage } from "../../model/document.ts";
import { selectedPictures } from "../../model/object-selection.ts";
import { readPart, withPart } from "../../model/package.ts";
import {
	childElements,
	element,
	findChild,
	replaceElement,
	withChildren,
	type XmlElement,
} from "../../model/xml.ts";

let tool: ReturnType<typeof createSession>;

/** The start of a PNG file, which gives its size. */
function png(width: number, height: number, name = "photo.png") {
	const bytes = new Uint8Array(24);
	bytes.set([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
	const view = new DataView(bytes.buffer);
	view.setUint32(16, width);
	view.setUint32(20, height);
	return { name, bytes };
}

const text = (name: string, content: string) => ({
	name,
	// In the realm of the tests, which jsdom's encoder is not.
	bytes: new Uint8Array(new TextEncoder().encode(content)),
});
const logo = text("logo.svg", '<svg width="200" height="100"/>');

const objects = () => tool.state().slides[(tool.state().current ?? 1) - 1]?.objects ?? [];
const last = () => objects().at(-1);
const insert = (args: Record<string, unknown>) => tool.run("insert.pictures", args);
const images = () =>
	[...(documentPackage()?.parts.keys() ?? [])].filter((path) => path.includes("media"));

/** Changes the selected picture's element, as a file made elsewhere may have it. */
function edit(change: (picture: XmlElement) => XmlElement): void {
	const [pack, slide, picture] = [documentPackage(), currentSlide(), selectedPictures()[0]];
	if (pack === null || slide === undefined || picture === undefined) throw new Error("No picture");
	const root = readPart(pack, slide.path);
	const changed = replaceElement(root, picture.source, change(picture.source));
	changeSlides(withPart(pack, slide.path, changed));
}

function withInside(parent: XmlElement, path: string, added: readonly XmlElement[]): XmlElement {
	const target = findChild(parent, path);
	if (target === undefined) throw new Error(`There is no ${path}`);
	return replaceElement(parent, target, withChildren(target, [...added, ...target.children]));
}

beforeEach(async () => {
	tool = createSession();
	await tool.run("file.new");
	await tool.run("slide.new", { layout: "Picture with Caption" });
});

describe("insert.pictures", () => {
	it("inserts several as one step, and nothing when one cannot be read", async () => {
		await insert({ files: [png(40, 40), logo] });
		expect(tool.state().selection.objects).toHaveLength(2);
		expect(tool.state().history.undo[0]).toBe("Insert Picture");
		await tool.run("edit.undo");
		expect(objects().filter(({ kind }) => kind === "picture")).toEqual([]);
		const mixed = insert({ files: [png(40, 40), text("notes.txt", "No picture")] });
		await expect(mixed).rejects.toThrow("notes.txt");
		expect(objects().filter(({ kind }) => kind === "picture")).toEqual([]);
	});

	it("fills a picture placeholder, cropping the picture alike on both sides", async () => {
		const place = objects().find(({ placeholder }) => placeholder === "pic");
		if (place === undefined) throw new Error("The layout has no picture placeholder");
		await insert({ files: [png(4 * place.width, 2 * place.height)], placeholder: place.name });
		const picture = selectedPictures()[0];
		expect(picture).toMatchObject({ placeholder: "pic", left: place.left, width: place.width });
		expect(picture?.crop.left).toBeCloseTo(0.25, 2);
		expect(picture?.crop.right).toBeCloseTo(0.25, 2);
		expect(picture?.crop.top).toBe(0);
		expect(objects().some(({ name }) => name === place.name)).toBe(false);
	});

	it("fits a picture inside a content placeholder", async () => {
		await tool.run("slide.new", { layout: "Title and Content" });
		const place = objects().find(({ placeholder }) => placeholder === "obj");
		await insert({ files: [png(100, 1000)], placeholder: place?.name });
		const picture = tool.state().selection.objects[0];
		const shown = objects().find(({ name }) => name === picture);
		expect(shown).toMatchObject({ placeholder: "obj", top: place?.top, height: place?.height });
		expect(shown?.width).toBeCloseTo((place?.height ?? 0) / 10, 2);
	});

	it("refuses a placeholder that takes no picture", async () => {
		const [title] = objects();
		for (const placeholder of [title?.name, "Nothing 9", 3]) {
			await expect(insert({ files: [png(4, 4)], placeholder })).rejects.toThrow();
		}
		expect(objects().every(({ kind }) => kind === "shape")).toBe(true);
	});

	it("answers bad files with a problem", async () => {
		for (const files of [undefined, [], 5, [null], [{ name: "a.png" }], [png(0, 4)]]) {
			await expect(insert({ files })).rejects.toThrow();
		}
	});

	it("waits for a view with a slide editor", async () => {
		await tool.run("view.slide-sorter");
		expect(tool.state().disabled).toContain("insert.pictures");
	});
});

describe("picture.change", () => {
	it("keeps the place of a turned picture, and drops its crop and last image", async () => {
		await insert({ files: [png(400, 200)] });
		await tool.run("arrange.rotate-right");
		edit((picture) =>
			replaceElement(
				picture,
				findChild(picture, "p:blipFill/a:stretch") ?? picture,
				element("a:srcRect", { l: 50_000 }),
			),
		);
		expect(selectedPictures()[0]?.crop.left).toBe(0.5);
		await tool.run("picture.change", { files: [png(100, 100)] });
		const [picture] = selectedPictures();
		expect(picture?.crop.left).toBe(0);
		expect(last()).toMatchObject({ rotation: 90, width: 150, height: 150, left: 405, top: 195 });
		expect(images()).toHaveLength(1);
	});

	it("is for one picture alone", async () => {
		await insert({ files: [png(40, 40), png(40, 40)] });
		expect(tool.state().disabled).toContain("picture.change");
		expect(tool.state().disabled).not.toContain("picture.reset");
	});
});

describe("picture.reset and picture.reset-size", () => {
	beforeEach(async () => {
		await insert({ files: [png(400, 200)] });
		await tool.run("object.resize-key", { direction: "right" });
		edit((picture) => {
			const crop = element("a:srcRect", { t: 10_000 });
			const lit = withInside(picture, "p:blipFill/a:blip", [element("a:grayscl")]);
			const cropped = withInside(lit, "p:blipFill", [crop]);
			const effects = [element("a:ln", { w: 12_700 }), element("a:effectLst")];
			return withInside(cropped, "p:spPr", effects);
		});
		await tool.run("arrange.flip-horizontal");
	});

	const partsOf = (path: string) =>
		childElements(findChild(selectedPictures()[0]?.source, path)).map(({ name }) => name);

	it("discard the formatting, and keep the size, flip and crop", async () => {
		const before = last();
		await tool.run("picture.reset");
		expect(last()).toMatchObject({ left: before?.left, width: before?.width, flipH: true });
		expect(partsOf("p:spPr")).toEqual(["a:xfrm", "a:prstGeom"]);
		expect(partsOf("p:blipFill")).toContain("a:srcRect");
		expect(partsOf("p:blipFill/a:blip")).toEqual([]);
	});

	it("give the picture its own size from its corner, whole and unflipped", async () => {
		const before = last();
		await tool.run("picture.reset-size");
		const { left, top } = before ?? {};
		expect(last()).toMatchObject({ left, top, width: 300, height: 150, flipH: false });
		expect(partsOf("p:blipFill")).not.toContain("a:srcRect");
		await tool.run("edit.undo");
		expect(last()).toEqual(before);
	});
});
