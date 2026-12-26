import { expect, test } from "vitest";
import {
	emptyToolkit,
	jpegImage,
	pageNames,
	pngImage,
	problemAfter,
	random,
	savePdf,
	shownSize,
	word,
} from "./support.ts";

test("pdf.images.png", async () => {
	const values = random("pdf.images.png");
	const size: [number, number] = [values.int(160, 640), values.int(120, 480)];
	const image = pngImage(`${word(values).toLowerCase()}.png`, size, values);
	const tall: [number, number] = [values.int(120, 240), values.int(320, 640)];
	const photo = jpegImage(`${word(values).toLowerCase()}.jpg`, tall);
	const tool = await emptyToolkit();
	await tool.run("file.add-images", { files: [image] });
	expect(pageNames(tool)).toEqual([`${image.name} page 1`]);
	expect(tool.state().problem).toBeNull();
	await tool.run("file.add-images", { files: [photo] });
	const names = [`${image.name} page 1`, `${photo.name} page 1`];
	expect(pageNames(tool)).toEqual(names);
	const saved = await savePdf(tool);
	const ratios = saved.pages.map(shownSize).map(({ width, height }) => width / height);
	expect(ratios).toHaveLength(2);
	expect(ratios[0]).toBeCloseTo(size[0] / size[1], 2);
	expect(ratios[1]).toBeCloseTo(tall[0] / tall[1], 2);

	const notes = {
		name: `${word(values).toLowerCase()}.txt`,
		bytes: new TextEncoder().encode(`${word(values)} ${word(values)}, not an image.\n`),
	};
	const problem = await problemAfter(tool, () => tool.run("file.add-images", { files: [notes] }));
	expect(problem).toContain(notes.name);
	expect(pageNames(tool)).toEqual(names);
});
