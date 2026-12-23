import { expect, test } from "vitest";
import {
	expectFrame,
	expectNear,
	fixture,
	objectNamed,
	objectNames,
	openFile,
	openFixture,
	problemAfter,
	random,
	savePptx,
	shapeNamed,
	slideAt,
} from "./support.ts";
import {
	expectClipFrame,
	expectSamePicture,
	hundredths,
	makePicture,
	mediaOf,
	mediaParts,
	mediaTiming,
	renamed,
	sameBytes,
	savedImage,
	savedSlide,
	TIME,
	textFile,
} from "./support-media.ts";

/** clip.mp4 as Insert > Video places it: its 320 x 240 px frame at 96 dpi, centred. */
const CLIP = { left: 360, top: 180, width: 240, height: 180 };

/** A time on a frame of clip.mp4's 25 fps, from `min` to `max` seconds. */
function frameTime(values: ReturnType<typeof random>, min: number, max: number): number {
	return (values.int(Math.ceil(min * 25), Math.floor(max * 25)) * 4) / 100;
}

test("slides.video.insert", async () => {
	const values = random("slides.video.insert");
	const clip = renamed(fixture("clip.mp4"), values);
	const notes = textFile(values, [clip.stem]);
	const tool = await openFixture("blank.pptx");
	await tool.run("insert.video", { files: [clip.file] });
	const problem = await problemAfter(tool, () => tool.run("insert.video", { files: [notes] }));
	expect(problem).toContain(notes.name);
	expect(objectNames(slideAt(tool, 1))).toEqual([clip.stem]);
	const video = objectNamed(tool, clip.stem, 1);
	expect(video.kind).toBe("video");
	expectFrame(video, CLIP);
	expect(tool.state().selection.objects).toEqual([clip.stem]);
	const pptx = await savePptx(tool);
	const slide = savedSlide(pptx);
	const shape = shapeNamed(slide, clip.stem);
	expect(
		mediaParts(pptx, slide, shape).some((bytes) => sameBytes(bytes, clip.file.bytes)),
		"the saved file embeds clip.mp4's bytes",
	).toBe(true);
	expectClipFrame(savedImage(pptx, slide, shape));
});

test("slides.video.poster", async () => {
	const values = random("slides.video.poster");
	const clip = renamed(fixture("clip.mp4"), values);
	const picture = makePicture(values, { taken: [clip.stem] });
	const tool = await openFixture("blank.pptx");
	await tool.run("insert.video", { files: [clip.file] });
	await tool.run("media.poster-file", { files: [picture.file] });
	const chosen = await savePptx(tool);
	const slide = savedSlide(chosen);
	const shape = shapeNamed(slide, clip.stem);
	expectSamePicture(savedImage(chosen, slide, shape), picture);
	expectFrame(shape, CLIP);
	expectFrame(objectNamed(tool, clip.stem, 1), CLIP);
	await tool.run("media.poster-reset");
	const reset = await savePptx(tool);
	const resetSlide = savedSlide(reset);
	expectClipFrame(savedImage(reset, resetSlide, shapeNamed(resetSlide, clip.stem)));
});

test("slides.video.full-screen", async () => {
	const values = random("slides.video.full-screen");
	const clip = renamed(fixture("clip.mp4"), values);
	const during = hundredths(values, 0.1, 1.8);
	const tool = await openFixture("blank.pptx");
	await tool.run("insert.video", { files: [clip.file] });
	await tool.run("media.full-screen", { on: true });
	await tool.run("media.start", { start: "Automatically" });
	const slide = savedSlide(await savePptx(tool));
	const timing = mediaTiming(slide, shapeNamed(slide, clip.stem), "p:video");
	expect(timing.attributes.fullScrn, "p:video fullScrn").toBe("1");
	const media = () => mediaOf(objectNamed(tool, clip.stem, 1));
	await tool.run("show.from-beginning");
	await tool.run("show.wait", { seconds: during });
	expect(media()).toMatchObject({ playing: true, inShow: "full-screen" });
	await tool.run("show.wait", { seconds: 2.2 - during });
	expect(media()).toMatchObject({ playing: false, inShow: "slide" });
	expect(tool.state().show).toMatchObject({ slide: 1, screen: "slide" });
});

test("slides.video.trim", async () => {
	const values = random("slides.video.trim");
	const clip = renamed(fixture("clip.mp4"), values);
	const start = frameTime(values, 0.2, 0.8);
	const end = frameTime(values, start + 0.6, 1.9);
	const fadeOut = hundredths(values, 0.1, Math.min(0.5, end - start - 0.1));
	const wait = end - start + hundredths(values, 0.05, 0.3);
	const tool = await openFixture("blank.pptx");
	await tool.run("insert.video", { files: [clip.file] });
	const media = () => mediaOf(objectNamed(tool, clip.stem, 1));
	await tool.run("media.trim", { start, end });
	await tool.run("media.fade", { fadeOut });
	await tool.run("media.play");
	await tool.run("show.wait", { seconds: wait });
	expect(media().playing, "playing after the wait").toBe(false);
	expectNear(media().position, end - start, TIME, "where playback stopped");
	const again = await openFile(await tool.save());
	const reopened = mediaOf(objectNamed(again, clip.stem, 1));
	expectNear(reopened.trimStart, start, TIME, "Start Time");
	expectNear(reopened.trimEnd, end, TIME, "End Time");
	expectNear(reopened.fadeOut, fadeOut, TIME, "Fade Out");
});

test("slides.video.bookmarks", async () => {
	const values = random("slides.video.bookmarks");
	const clip = renamed(fixture("clip.mp4"), values);
	const first = frameTime(values, 0.1, 0.9);
	const second = frameTime(values, first + 0.2, 1.8);
	const tool = await openFixture("blank.pptx");
	await tool.run("insert.video", { files: [clip.file] });
	await tool.run("media.seek", { to: first });
	await tool.run("media.add-bookmark");
	await tool.run("media.seek", { to: second });
	await tool.run("media.add-bookmark");
	const added = mediaOf(objectNamed(tool, clip.stem, 1));
	expect(added.bookmarks.map((each) => each.name)).toEqual(["Bookmark 1", "Bookmark 2"]);
	expectNear(added.bookmarks[0]?.time, first, TIME, "Bookmark 1's time");
	expectNear(added.bookmarks[1]?.time, second, TIME, "Bookmark 2's time");
	await tool.run("media.remove-bookmark", { name: "Bookmark 1" });
	const again = await openFile(await tool.save());
	const kept = mediaOf(objectNamed(again, clip.stem, 1));
	expect(kept.bookmarks.map((each) => each.name)).toEqual(["Bookmark 2"]);
	expectNear(kept.bookmarks[0]?.time, second, TIME, "Bookmark 2's time after reopening");
});

test("slides.video.show", async () => {
	const clip = renamed(fixture("clip.mp4"), random("slides.video.show"));
	const tool = await openFixture("blank.pptx");
	await tool.run("insert.video", { files: [clip.file] });
	await tool.run("media.start", { start: "In Click Sequence" });
	await tool.run("media.hide-during-show", { on: true });
	const media = () => mediaOf(objectNamed(tool, clip.stem, 1));
	await tool.run("show.from-beginning");
	expect(media(), "before the click").toMatchObject({ playing: false, inShow: "hidden" });
	await tool.run("show.click");
	expect(media(), "after the click").toMatchObject({ playing: true, inShow: "slide" });
	expectNear(media().position, 0, TIME, "the position the click plays from");
});
