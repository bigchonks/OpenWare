import { PDFDocument, PDFName, type PDFRef } from "pdf-lib";
import { describe, expect, it } from "vitest";
import { pdfSummary } from "./documents.ts";

interface FormSource {
	content: string;
	/** The name under which the form's own resources hold the form itself. */
	drawsItself?: string;
}

/** A one-page PDF whose page content is `page`, with the form /F0 for it to draw. */
async function pdfWithForm(page: string, form: FormSource): Promise<Uint8Array> {
	const document = await PDFDocument.create();
	const { context } = document;
	const ref: PDFRef = context.nextRef();
	const own = form.drawsItself === undefined ? {} : { XObject: { [form.drawsItself]: ref } };
	context.assign(
		ref,
		context.flateStream(form.content, {
			Type: "XObject",
			Subtype: "Form",
			BBox: [0, 0, 10, 10],
			Resources: own,
		}),
	);
	const node = document.addPage([200, 100]).node;
	node.set(PDFName.of("Resources"), context.obj({ XObject: { F0: ref } }));
	node.set(PDFName.of("Contents"), context.register(context.flateStream(page)));
	return document.save();
}

describe("pdfSummary", () => {
	it("reads the text and marks of a form each time the page draws it", async () => {
		const draws = 3000;
		const bytes = await pdfWithForm("(Page) Tj ".concat("/F0 Do ".repeat(draws)), {
			content: "BT (Stamp) Tj ET 0 0 5 5 re f",
		});
		const [page] = (await pdfSummary(bytes)).pages;
		expect(page?.text).toBe(["Page", ...new Array(draws).fill("Stamp")].join(" "));
		expect(page?.marks).toBe(1 + draws * 3);
		expect([page?.width, page?.height, page?.rotation]).toEqual([200, 100, 0]);
	});

	it("stops reading forms that draw themselves without end", async () => {
		const fanOut = 6;
		const bytes = await pdfWithForm("/F0 Do", {
			content: "/S Do ".repeat(fanOut),
			drawsItself: "S",
		});
		const [page] = (await pdfSummary(bytes)).pages;
		// Each form that was read counts its draws, whether those were read in turn or not.
		const read = ((page?.marks ?? 0) - 1) / fanOut;
		expect(Number.isInteger(read)).toBe(true);
		expect(read).toBeGreaterThan(3000);
		expect(read).toBeLessThan(fanOut ** 7);
	}, 30_000);
});
