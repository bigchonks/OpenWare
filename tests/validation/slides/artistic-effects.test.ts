import { expect, test } from "vitest";
import { expectFrame, objectNamed, openFixture, random, savePptx } from "./support.ts";
import {
	artisticEffects,
	imageEffects,
	makePicture,
	pictureOf,
	savedPicture,
} from "./support-media.ts";

test("slides.artistic-effects.blur", async () => {
	const picture = makePicture(random("slides.artistic-effects.blur"));
	const tool = await openFixture("blank.pptx");
	await tool.run("insert.pictures", { files: [picture.file] });
	await tool.run("picture.artistic-effect", { effect: "Blur" });
	expectFrame(objectNamed(tool, "Picture 1", 1), picture.frame);
	const { shape } = savedPicture(await savePptx(tool), "Picture 1");
	expect(artisticEffects(shape)).toEqual(["a14:artisticBlur"]);
});

test("slides.artistic-effects.replace", async () => {
	const picture = makePicture(random("slides.artistic-effects.replace"));
	const tool = await openFixture("blank.pptx");
	await tool.run("insert.pictures", { files: [picture.file] });
	await tool.run("picture.artistic-effect", { effect: "Pencil Sketch" });
	await tool.run("picture.artistic-effect", { effect: "Glass" });
	const { shape } = savedPicture(await savePptx(tool), "Picture 1");
	expect(artisticEffects(shape)).toEqual(["a14:artisticGlass"]);
});

test("slides.artistic-effects.options", async () => {
	const values = random("slides.artistic-effects.options");
	const picture = makePicture(values);
	const transparency = values.int(1, 99);
	const tool = await openFixture("blank.pptx");
	await tool.run("insert.pictures", { files: [picture.file] });
	await tool.run("picture.format-pane", { on: true, tab: "Effects" });
	await tool.run("picture.artistic-effect", { effect: "Blur", transparency });
	expect(pictureOf(objectNamed(tool, "Picture 1", 1)).artisticEffect).toEqual({
		name: "Blur",
		transparency,
	});
	const { shape } = savedPicture(await savePptx(tool), "Picture 1");
	const blur = imageEffects(shape).find((effect) => effect.name === "a14:artisticBlur");
	expect(Number(blur?.attributes.trans), "a14:artisticBlur trans").toBe(transparency * 1000);
});

test("slides.artistic-effects.none", async () => {
	const values = random("slides.artistic-effects.none");
	const picture = makePicture(values);
	const brightness = values.pick([-40, -20, 20, 40]);
	const tool = await openFixture("blank.pptx");
	await tool.run("insert.pictures", { files: [picture.file] });
	await tool.run("picture.corrections", { brightness });
	await tool.run("picture.artistic-effect", { effect: "Blur" });
	await tool.run("picture.artistic-effect", { effect: "None" });
	const { shape } = savedPicture(await savePptx(tool), "Picture 1");
	expect(artisticEffects(shape)).toEqual([]);
	const kept = imageEffects(shape).find((effect) => effect.name === "a14:brightnessContrast");
	expect(Number(kept?.attributes.bright), "a14:brightnessContrast bright").toBe(brightness * 1000);
});
