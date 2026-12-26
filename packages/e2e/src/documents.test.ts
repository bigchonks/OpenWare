import { PDFDocument, PDFName, type PDFRef } from "pdf-lib";
import { describe, expect, it } from "vitest";
import { pdfSummary } from "./documents.ts";

interface FormSource {
	content: string;
	matrix?: number[];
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
			...(form.matrix && { Matrix: form.matrix }),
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

	it("says where each text starts, in the page and in the forms it draws", async () => {
		const lines = "BT 10 90 Td (a) Tj 5 -12 TD (b) Tj T* (c) Tj 14 TL (d) ' ET";
		const flipped = "q 1 0 0 -1 0 100 cm BT 1 0 0 1 20 30 Tm (e) Tj ET Q";
		const page = `${lines} ${flipped} q 0.5 0 0 0.5 100 0 cm /F0 Do Q BT 1 2 Td (g) Tj ET`;
		const form = { content: "BT 8 4 Td (f) Tj ET", matrix: [2, 0, 0, 2, 10, 0] };
		const [summary] = (await pdfSummary(await pdfWithForm(page, form))).pages;
		expect(summary?.text).toBe("a b c d e f g");
		expect(summary?.textStarts).toEqual([
			[10, 90],
			[15, 78],
			[15, 66],
			[15, 52],
			[20, 70],
			[113, 4],
			[1, 2],
		]);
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
