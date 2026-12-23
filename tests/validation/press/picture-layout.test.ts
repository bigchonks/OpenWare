import { expect, test } from "vitest";
import { imageInfo } from "../../harness/office/pictures.ts";
import {
	descendants,
	newDocument,
	objectNamed,
	type Press,
	random,
	saveDocx,
	textsIn,
	word,
} from "./support.ts";
import {
	expectSize,
	GRAPHIC,
	kinds,
	linesOf,
	type MadePicture,
	makePicture,
	makeSvg,
	OBJECT,
	openPicture,
	smartartOf,
} from "./support-media.ts";

/** The name of the document's only object, a SmartArt graphic. */
function onlyGraphic(tool: Press): string {
	expect(kinds(tool), "the document's objects").toEqual(["smartart"]);
	return tool.state().objects[0]?.name ?? "";
}

const imageOf = (format: string, { width, height }: Pick<MadePicture, "width" | "height">) => ({
	format,
	width,
	height,
});

test("press.picture-layout.convert", async () => {
	const values = random("press.picture-layout.convert");
	const [picture, svg] = [makePicture(values), makeSvg(values)];
	const pictureFirst = values.pick([true, false]);
	const files = pictureFirst ? [picture.file, svg.file] : [svg.file, picture.file];
	const images = [imageOf("png", picture), imageOf("svg", svg)];
	const tool = await newDocument();
	await tool.run("insert.pictures", { files });
	await tool.run("picture.layout", { layout: "Picture Caption List" });
	const name = onlyGraphic(tool);
	expect(textsIn(tool)).toEqual([OBJECT]);
	expect(tool.state().selection.objects).toEqual([name]);
	const graphic = smartartOf(tool, name);
	expect(graphic.layout).toBe("Picture Caption List");
	expect(graphic.images).toEqual(pictureFirst ? images : images.reverse());
	expect(graphic.lines).toEqual(linesOf(["", ""]));
});

test("press.picture-layout.single", async () => {
	const { tool, picture, texts } = await openPicture(random("press.picture-layout.single"));
	await tool.run("picture.layout", { layout: "Picture Grid" });
	const name = onlyGraphic(tool);
	expect(textsIn(tool)).toEqual(texts);
	expect(objectNamed(tool, name).anchor.paragraph).toBe(2);
	expectSize(objectNamed(tool, name), GRAPHIC);
	const graphic = smartartOf(tool, name);
	expect(graphic.layout).toBe("Picture Grid");
	expect(graphic.images).toEqual([imageOf("png", picture)]);
	const docx = await saveDocx(tool);
	const images = docx.paths
		.filter((path) => !/\.(xml|rels)$/.test(path))
		.map((path) => imageInfo(docx.bytes(path)));
	expect(images, "the images in the file").toContainEqual(imageOf("png", picture));
	expect(descendants(docx.document, "pic:pic"), "pic:pic").toEqual([]);
});

test("press.picture-layout.text", async () => {
	const values = random("press.picture-layout.text");
	const { tool, picture, texts } = await openPicture(values);
	await tool.run("picture.layout", { layout: "Picture Caption List" });
	const name = onlyGraphic(tool);
	const text = word(values);
	await tool.run("smartart.set-text", { text });
	expect(smartartOf(tool, name).lines).toEqual(linesOf([text]));
	expect(smartartOf(tool, name).images).toEqual([imageOf("png", picture)]);
	await tool.run("edit.undo");
	expect(smartartOf(tool, name).lines).toEqual(linesOf([""]));
	await tool.run("edit.undo");
	expect(kinds(tool)).toEqual(["picture"]);
	expect(textsIn(tool)).toEqual(texts);
	expectSize(objectNamed(tool, "Picture 1"), picture.frame);
});
