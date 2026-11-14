import { expect, test } from "vitest";
import { emptyToolkit, fixture, pageNames, savePdf, shownSize } from "./support.ts";

test("pdf.images.png", async () => {
	const tool = await emptyToolkit();
	await tool.run("file.add-images", { files: [fixture("photo.png")] });
	expect(pageNames(tool)).toEqual(["photo.png page 1"]);
	const saved = await savePdf(tool);
	const ratios = saved.pages.map(shownSize).map(({ width, height }) => width / height);
	expect(ratios).toHaveLength(1);
	expect(ratios[0]).toBeCloseTo(4 / 3, 2);
});
