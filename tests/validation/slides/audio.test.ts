import { expect, test } from "vitest";
import {
	expectNear,
	find,
	objectNamed,
	objectNames,
	openFile,
	openFixture,
	problemAfter,
	random,
	readPptx,
	savePptx,
	selectObjects,
	shapeNamed,
	slideAt,
	TOLERANCE,
} from "./support.ts";
import {
	makeSound,
	mediaOf,
	mediaParts,
	mediaTiming,
	sameBytes,
	savedSlide,
	hundredths as seconds,
	TIME,
	textFile,
} from "./support-media.ts";

test("slides.audio.insert", async () => {
	const values = random("slides.audio.insert");
	const sound = makeSound(values);
	const notes = textFile(values, [sound.stem]);
	const tool = await openFixture("blank.pptx");
	await tool.run("insert.audio", { files: [sound.file] });
	const problem = await problemAfter(tool, () => tool.run("insert.audio", { files: [notes] }));
	expect(problem).toContain(notes.name);
	expect(objectNames(slideAt(tool, 1))).toEqual([sound.stem]);
	const audio = objectNamed(tool, sound.stem, 1);
	expect(audio.kind).toBe("audio");
	expectNear(audio.left + audio.width / 2, 480, TOLERANCE.length, "the icon's centre across");
	expectNear(audio.top + audio.height / 2, 270, TOLERANCE.length, "the icon's centre down");
	expect(tool.state().selection.objects).toEqual([sound.stem]);
	expect(mediaOf(audio)).toMatchObject({ start: "In Click Sequence", volume: "High" });
	const pptx = await savePptx(tool);
	const slide = savedSlide(pptx);
	const embedded = mediaParts(pptx, slide, shapeNamed(slide, sound.stem));
	expect(
		embedded.some((bytes) => sameBytes(bytes, sound.file.bytes)),
		"the saved file embeds the WAV file's bytes",
	).toBe(true);
});

test("slides.audio.play", async () => {
	const values = random("slides.audio.play");
	const sound = makeSound(values, 0.8, 1.6);
	const played = seconds(values, 0.2, sound.seconds - 0.3);
	const paused = seconds(values, 0.1, 0.8);
	const rest = sound.seconds - played + seconds(values, 0.05, 0.3);
	const tool = await openFixture("blank.pptx");
	await tool.run("insert.audio", { files: [sound.file] });
	const media = () => mediaOf(objectNamed(tool, sound.stem, 1));
	await tool.run("media.play");
	await tool.run("show.wait", { seconds: played });
	expect(media().playing, "playing after the first wait").toBe(true);
	expectNear(media().position, played, TIME, "the position after the first wait");
	await tool.run("media.play");
	await tool.run("show.wait", { seconds: paused });
	expect(media().playing, "playing while paused").toBe(false);
	expectNear(media().position, played, TIME, "the position while paused");
	await tool.run("media.play");
	await tool.run("show.wait", { seconds: rest });
	expect(media().playing, "playing after the end").toBe(false);
	expectNear(media().position, sound.seconds, TIME, "the position after the end");
});

test("slides.audio.options", async () => {
	const values = random("slides.audio.options");
	const sound = makeSound(values);
	const level = values.pick(["Low", "Medium", "Mute"]);
	const tool = await openFixture("blank.pptx");
	await tool.run("insert.audio", { files: [sound.file] });
	await tool.run("media.volume", { level });
	await tool.run("media.loop", { on: true });
	await tool.run("media.hide-during-show", { on: true });
	await tool.run("media.rewind", { on: true });
	const saved = await tool.save();
	const again = await openFile(saved);
	expect(mediaOf(objectNamed(again, sound.stem, 1))).toMatchObject({
		volume: level,
		loop: true,
		hideDuringShow: true,
		rewind: true,
		start: "In Click Sequence",
	});
	const slide = savedSlide(readPptx(saved));
	const timing = mediaTiming(slide, shapeNamed(slide, sound.stem), "p:audio");
	const node = find(timing, "p:cMediaNode");
	expect(node?.attributes.showWhenStopped, "p:cMediaNode showWhenStopped").toBe("0");
	expect(find(node, "p:cTn")?.attributes.repeatCount, "p:cTn repeatCount").toBe("indefinite");
});

test("slides.audio.background", async () => {
	const sound = makeSound(random("slides.audio.background"));
	const tool = await openFixture("blank.pptx");
	await tool.run("insert.audio", { files: [sound.file] });
	const media = () => mediaOf(objectNamed(tool, sound.stem, 1));
	await tool.run("media.play-in-background");
	expect(media()).toMatchObject({
		start: "Automatically",
		playAcrossSlides: true,
		loop: true,
		hideDuringShow: true,
	});
	const slide = savedSlide(await savePptx(tool));
	const timing = mediaTiming(slide, shapeNamed(slide, sound.stem), "p:audio");
	expect(find(timing, "p:cMediaNode")?.attributes.numSld, "p:cMediaNode numSld").toBe("999");
	await tool.run("media.no-style");
	expect(media()).toMatchObject({
		start: "In Click Sequence",
		playAcrossSlides: false,
		loop: false,
		hideDuringShow: false,
	});
});

test("slides.audio.trim", async () => {
	const values = random("slides.audio.trim");
	const sound = makeSound(values, 1, 1.6);
	const start = seconds(values, 0.1, 0.4);
	const end = seconds(values, start + 0.3, sound.seconds - 0.05);
	const [fadeIn, fadeOut] = [seconds(values, 0.05, 0.12), seconds(values, 0.05, 0.12)];
	const wait = end - start + seconds(values, 0.05, 0.3);
	const wrong = seconds(values, Math.max(0.01, start - 0.1), start);
	const tool = await openFixture("blank.pptx");
	await tool.run("insert.audio", { files: [sound.file] });
	const media = () => mediaOf(objectNamed(tool, sound.stem, 1));
	await tool.run("media.trim", { start, end });
	await tool.run("media.fade", { fadeIn, fadeOut });
	await tool.run("media.play");
	await tool.run("show.wait", { seconds: wait });
	expect(media().playing, "playing after the wait").toBe(false);
	expectNear(media().position, end - start, TIME, "where playback stopped");
	const problem = await problemAfter(tool, () => tool.run("media.trim", { end: wrong }));
	expect(problem, `End Time ${wrong} s is a problem`).not.toBe("");
	expectNear(media().trimEnd, end, TIME, "End Time after the problem");
	const again = await openFile(await tool.save());
	const reopened = mediaOf(objectNamed(again, sound.stem, 1));
	expectNear(reopened.trimStart, start, TIME, "Start Time");
	expectNear(reopened.trimEnd, end, TIME, "End Time");
	expectNear(reopened.fadeIn, fadeIn, TIME, "Fade In");
	expectNear(reopened.fadeOut, fadeOut, TIME, "Fade Out");
});

test("slides.audio.show", async () => {
	const values = random("slides.audio.show");
	const sound = makeSound(values, 1, 1.6);
	const wait = seconds(values, 0.1, 0.4);
	const tool = await openFixture("deck.pptx");
	await tool.run("slide.select", { slide: 1 });
	await tool.run("insert.audio", { files: [sound.file] });
	await tool.run("media.start", { start: "Automatically" });
	await tool.run("media.play-across-slides", { on: true });
	const media = () => mediaOf(objectNamed(tool, sound.stem, 1));
	await tool.run("show.from-beginning");
	await tool.run("show.wait", { seconds: wait });
	expect(tool.state().show?.slide).toBe(1);
	expect(media().playing, "playing on slide 1").toBe(true);
	expectNear(media().position, wait, TIME, "the position on slide 1");
	await tool.run("show.next");
	expect(tool.state().show?.slide).toBe(2);
	expect(media().playing, "playing on slide 2 across slides").toBe(true);
	await tool.run("show.end");
	await selectObjects(tool, 1, sound.stem);
	await tool.run("media.play-across-slides", { on: false });
	await tool.run("show.from-beginning");
	await tool.run("show.wait", { seconds: wait });
	expect(media().playing, "playing on slide 1 again").toBe(true);
	await tool.run("show.next");
	expect(tool.state().show?.slide).toBe(2);
	expect(media().playing, "playing on slide 2 without Play Across Slides").toBe(false);
});
