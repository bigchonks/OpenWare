import { expect, test } from "vitest";
import { emptyToolkit, pageNames, pngImage, random, savePdf, shownSize, word } from "./support.ts";

test("pdf.images.png", async () => {
	const values = random("pdf.images.png");
	const size: [number, number] = [values.int(160, 640), values.int(120, 480)];
	const image = pngImage(`${word(values).toLowerCase()}.png`, size, values);
	const tool = await emptyToolkit();
	await tool.run("file.add-images", { files: [image] });
	expect(pageNames(tool)).toEqual([`${image.name} page 1`]);
	const saved = await savePdf(tool);
	const ratios = saved.pages.map(shownSize).map(({ width, height }) => width / height);
	expect(ratios).toHaveLength(1);
	expect(ratios[0]).toBeCloseTo(size[0] / size[1], 2);
});
