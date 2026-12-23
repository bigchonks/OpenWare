import { expect, test } from "vitest";
import {
	expectFrame,
	fixture,
	objectNamed,
	openFixture,
	problemAfter,
	random,
	savePptx,
	selectObjects,
} from "./support.ts";
import {
	expectDialog,
	expectSamePicture,
	makePicture,
	savedPicture,
	srcRect,
} from "./support-media.ts";

/** photo.jpg as Insert > Pictures places it on a 16:9 slide: as tall as the slide, centred. */
const PHOTO = { left: 120, top: 0, width: 720, height: 540 };

test("slides.compress.email", async () => {
	const tool = await openFixture("blank.pptx");
	await tool.run("insert.pictures", { files: [fixture("photo.jpg")] });
	await tool.run("picture.compress", { resolution: "email" });
	expectFrame(objectNamed(tool, "Picture 1", 1), PHOTO);
	const { image } = savedPicture(await savePptx(tool), "Picture 1");
	expect(image.info).toEqual({ format: "jpeg", width: 960, height: 720 });
});

test("slides.compress.cropped", async () => {
	const tool = await openFixture("blank.pptx");
	await tool.run("insert.pictures", { files: [fixture("photo.jpg")] });
	await tool.run("picture.crop-mode", { on: true });
	await tool.run("picture.crop", { left: 360 });
	await tool.run("picture.crop-mode", { on: false });
	await tool.run("picture.compress");
	expectFrame(objectNamed(tool, "Picture 1", 1), { left: 480, top: 0, width: 360, height: 540 });
	const { shape, image } = savedPicture(await savePptx(tool), "Picture 1");
	expect(image.info).toEqual({ format: "jpeg", width: 800, height: 1200 });
	expect(srcRect(shape), "a:srcRect").toEqual({ l: 0, t: 0, r: 0, b: 0 });
});

test("slides.compress.all", async () => {
	const tool = await openFixture("blank.pptx");
	await tool.run("insert.pictures", { files: [fixture("photo.jpg")] });
	await tool.run("insert.pictures", { files: [fixture("photo.jpg")] });
	await selectObjects(tool, 1, "Picture 2");
	const sizes = async () => {
		const pptx = await savePptx(tool);
		return ["Picture 1", "Picture 2"].map((name) => {
			const { info } = savedPicture(pptx, name).image;
			return [info.width, info.height];
		});
	};
	await tool.run("picture.compress", { resolution: "email", onlyThisPicture: true });
	expect(await sizes(), "after compressing Picture 2 alone").toEqual([
		[1600, 1200],
		[960, 720],
	]);
	await tool.run("picture.compress", { resolution: "email", onlyThisPicture: false });
	expect(await sizes(), "after compressing every picture").toEqual([
		[960, 720],
		[960, 720],
	]);
});

test("slides.compress.disabled", async () => {
	const picture = makePicture(random("slides.compress.disabled"));
	const tool = await openFixture("blank.pptx");
	await tool.run("insert.pictures", { files: [picture.file] });
	const problem = await problemAfter(tool, () =>
		tool.run("picture.compress", { resolution: "web" }),
	);
	expect(problem, "Web (150 ppi) is a problem").not.toBe("");
	expectSamePicture(savedPicture(await savePptx(tool), "Picture 1").image, picture);
	await tool.run("picture.compress", { resolution: "email" });
	expectSamePicture(savedPicture(await savePptx(tool), "Picture 1").image, picture);
});

test("slides.compress.settings", async () => {
	const values = random("slides.compress.settings");
	const tool = await openFixture("blank.pptx");
	await tool.run("insert.pictures", { files: [fixture("photo.jpg")] });
	// photo.jpg is 1600 px across 10 in, 160 ppi: Web and Email are the resolutions it allows.
	await expectDialog(
		tool,
		"picture.compress",
		{ onlyThisPicture: true, deleteCroppedAreas: true, resolution: "default" },
		[
			{ onlyThisPicture: false },
			{ deleteCroppedAreas: false },
			{ resolution: values.pick(["web", "email"]) },
		],
	);
});
