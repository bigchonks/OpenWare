import { expect, test } from "vitest";
import type { SlideObject } from "../../../packages/tool-sdk/src/headless/index.ts";
import { openFixture, random, selectObjects, slideAt } from "./support.ts";
import { makePicture, makeSound, makeSvg } from "./support-media.ts";

/** The one SmartArt graphic a slide holds, after checking that it holds nothing else. */
function onlyGraphic(objects: readonly SlideObject[]): SlideObject {
	expect(
		objects.map((object) => object.kind),
		"the slide's objects",
	).toEqual(["smartart"]);
	return objects[0] as SlideObject;
}

test("slides.picture-layout.convert", async () => {
	const values = random("slides.picture-layout.convert");
	const picture = makePicture(values);
	const svg = makeSvg(values, [picture.stem]);
	const tool = await openFixture("blank.pptx");
	await tool.run("insert.pictures", { files: [picture.file] });
	await tool.run("insert.pictures", { files: [svg.file] });
	// photo.png is Picture 1 and logo.svg Picture 2; the order of selecting decides the order of the shapes.
	const [first, second] = values.shuffle([
		{ name: "Picture 1", image: { format: "png", width: picture.width, height: picture.height } },
		{ name: "Picture 2", image: { format: "svg", width: svg.width, height: svg.height } },
	]);
	await selectObjects(tool, 1, first?.name ?? "");
	await tool.run("object.select", { objects: [second?.name], mode: "toggle" });
	await tool.run("picture.layout", { layout: "Picture Caption List" });
	const graphic = onlyGraphic(slideAt(tool, 1).objects);
	expect(graphic.smartart?.layout).toBe("Picture Caption List");
	expect(graphic.images).toEqual([first?.image, second?.image]);
	expect(graphic.smartart?.lines.map((line) => line.text).join("")).toBe("");
	expect(tool.state().selection.objects).toEqual([graphic.name]);
});

test("slides.picture-layout.single", async () => {
	const picture = makePicture(random("slides.picture-layout.single"));
	const tool = await openFixture("blank.pptx");
	await tool.run("insert.pictures", { files: [picture.file] });
	await tool.run("picture.layout", { layout: "Picture Grid" });
	const graphic = onlyGraphic(slideAt(tool, 1).objects);
	expect(graphic.smartart?.layout).toBe("Picture Grid");
	expect(graphic.images).toEqual([{ format: "png", width: picture.width, height: picture.height }]);
});

test("slides.picture-layout.audio", async () => {
	const sound = makeSound(random("slides.picture-layout.audio"));
	const tool = await openFixture("blank.pptx");
	await tool.run("insert.audio", { files: [sound.file] });
	expect(tool.state().disabled).toContain("picture.layout");
	await tool.run("picture.layout", { layout: "Picture Grid" }).catch(() => undefined);
	expect(slideAt(tool, 1).objects.map((object) => [object.name, object.kind])).toEqual([
		[sound.stem, "audio"],
	]);
});
