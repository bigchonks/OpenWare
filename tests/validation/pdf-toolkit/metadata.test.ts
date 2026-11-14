import { expect, test } from "vitest";
import { emptyToolkit, fixture, openPdf, savePdf } from "./support.ts";

test("pdf.metadata.view", async () => {
	const tool = await emptyToolkit();
	await tool.open([fixture("alpha.pdf")]);
	expect(tool.state().title).toBe("Alpha");
	expect(tool.state().author).toBe("Suite Fixtures");
});

test("pdf.metadata.edit", async () => {
	const tool = await openPdf();
	await tool.run("metadata.set", { title: "Quarterly report" });
	const saved = await savePdf(tool);
	expect(saved.title).toBe("Quarterly report");
	expect(saved.pages).toHaveLength(3);
});
