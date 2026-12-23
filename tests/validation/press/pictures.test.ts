import { expect, test } from "vitest";
import {
	descendants,
	fixture,
	makeLine,
	newDocument,
	objectNamed,
	objectNames,
	openFile,
	place,
	problemAfter,
	random,
	saveDocx,
	selectText,
	textAt,
	textsIn,
	word,
} from "./support.ts";
import {
	expectSamePicture,
	expectSize,
	makePicture,
	makeSvg,
	newWithPictures,
	OBJECT,
	openPicture,
	savedPicture,
	savedSvg,
} from "./support-media.ts";

test("press.pictures.insert", async () => {
	const values = random("press.pictures.insert");
	const line = makeLine(values);
	const picture = makePicture(values);
	const { text } = line.paragraph(1);
	const chosen = line.word(1, values.int(2, 6));
	const tool = await openFile(line.file);
	await selectText(tool, 1, chosen.text);
	await tool.run("insert.pictures", { files: [picture.file] });
	expect(textAt(tool, 1)).toBe(text.slice(0, chosen.start) + OBJECT + text.slice(chosen.end));
	expect(tool.state().selection.objects).toEqual(["Picture 1"]);
	expect(objectNamed(tool, "Picture 1").wrapping).toBe("in-line");
	expectSize(objectNamed(tool, "Picture 1"), picture.frame);
	const { object, image } = savedPicture(await saveDocx(tool));
	expect(object.xml.name).toBe("wp:inline");
	expect(object.altText, "the alternative text").toBe("");
	expectSize(object, picture.frame);
	expectSamePicture(image, picture);
});

test("press.pictures.column", async () => {
	const tool = await newWithPictures(fixture("photo.jpg"));
	// A4 less its margins is 451.3 pt wide, and the picture is 4 to 3.
	expectSize(objectNamed(tool, "Picture 1"), { width: 451.3, height: 338.475 });
	expect(tool.state().pages).toHaveLength(1);
	const { object, image } = savedPicture(await saveDocx(tool));
	expectSize(object, { width: 451.3, height: 338.475 });
	expect(image.info).toEqual({ format: "jpeg", width: 1600, height: 1200 });
});

test("press.pictures.several", async () => {
	const values = random("press.pictures.several");
	const [picture, svg] = [makePicture(values), makeSvg(values)];
	const tool = await newDocument();
	await tool.run("insert.pictures", { files: [picture.file, svg.file] });
	expect(textAt(tool, 1)).toBe(OBJECT.repeat(2));
	expect(objectNames(tool)).toEqual(["Picture 1", "Picture 2"]);
	expect(tool.state().selection.objects).toEqual(["Picture 1", "Picture 2"]);
	expectSize(objectNamed(tool, "Picture 1"), picture.frame);
	expectSize(objectNamed(tool, "Picture 2"), svg.frame);
	const docx = await saveDocx(tool);
	const { width, height } = svg;
	expect(savedSvg(docx, "Picture 2").info).toEqual({ format: "svg", width, height });
	expect(savedPicture(docx, "Picture 2").image.info.format, "the copy in a:blip").toBe("png");
	await tool.run("insert.pictures", { files: [picture.file] });
	expect(textAt(tool, 1)).toBe(OBJECT.repeat(3));
	expect(objectNames(tool)).toEqual(["Picture 1", "Picture 2", "Picture 3"]);
});

test("press.pictures.invalid", async () => {
	const values = random("press.pictures.invalid");
	const line = makeLine(values);
	const picture = makePicture(values);
	const notes = {
		name: `${word(values).toLowerCase()}.txt`,
		bytes: new TextEncoder().encode(`${word(values)}, plain text.\n`),
	};
	const tool = await openFile(line.file);
	await place(tool, 1, line.word(1, values.int(2, 7)).start);
	const problem = await problemAfter(tool, () =>
		tool.run("insert.pictures", { files: [picture.file, notes] }),
	);
	expect(problem).toBe(`Press cannot open ${notes.name}. It is not a picture or is damaged.`);
	expect(tool.state().objects).toEqual([]);
	expect(textsIn(tool)).toEqual([line.paragraph(1).text]);
});

test("press.pictures.change", async () => {
	const values = random("press.pictures.change");
	const svg = makeSvg(values);
	const { tool, picture } = await openPicture(values);
	await tool.run("picture.change", { files: [svg.file] });
	const scale = Math.min(
		picture.frame.width / svg.frame.width,
		picture.frame.height / svg.frame.height,
	);
	const fitted = { width: svg.frame.width * scale, height: svg.frame.height * scale };
	expect(objectNames(tool)).toEqual(["Picture 1"]);
	expect(textAt(tool, 2)).toBe(OBJECT);
	expectSize(objectNamed(tool, "Picture 1"), fitted);
	const { width, height } = svg;
	expect(savedSvg(await saveDocx(tool), "Picture 1").info).toEqual({
		format: "svg",
		width,
		height,
	});
	await tool.run("picture.reset");
	expectSize(objectNamed(tool, "Picture 1"), fitted);
	await tool.run("picture.reset-size");
	expectSize(objectNamed(tool, "Picture 1"), svg.frame);
});

test("press.pictures.size", async () => {
	const values = random("press.pictures.size");
	const picture = makePicture(values);
	const [width, height] = [values.int(100, 400), values.int(60, 300)];
	const tool = await newWithPictures(picture.file);
	await tool.run("object.size", { width });
	expectSize(objectNamed(tool, "Picture 1"), {
		width,
		height: (width * picture.height) / picture.width,
	});
	const { object } = savedPicture(await saveDocx(tool));
	const locks = ["a:graphicFrameLocks", "a:picLocks"]
		.flatMap((name) => descendants(object.xml, name))
		.map((lock) => lock.attributes.noChangeAspect);
	expect(
		locks.some((value) => value === "1" || value === "true"),
		"noChangeAspect",
	).toBe(true);
	await tool.run("object.size", { lockAspectRatio: false, height });
	expectSize(objectNamed(tool, "Picture 1"), { width, height });
	expect(textsIn(tool)).toEqual([OBJECT]);
});
