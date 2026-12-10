import { degrees, type PDFDocument, rgb, StandardFonts } from "pdf-lib";
import { createSignal } from "solid-js";
import type { Commands } from "../../model/command.ts";
import { addSaveStep, setProblem } from "../../model/document.ts";
import { t } from "../../text.ts";

const fontSize = 48;

/** Makes Save PDF stamp `text` diagonally across the middle of every page. */
function addWatermark(text: string): void {
	addSaveStep("watermark", async (output: PDFDocument) => {
		const font = await output.embedFont(StandardFonts.HelveticaBold);
		const width = font.widthOfTextAtSize(text, fontSize);
		for (const pdfPage of output.getPages()) {
			pdfPage.drawText(text, {
				x: (pdfPage.getWidth() - width * Math.SQRT1_2) / 2,
				y: (pdfPage.getHeight() - width * Math.SQRT1_2) / 2,
				size: fontSize,
				font,
				rotate: degrees(45),
				color: rgb(0.6, 0.6, 0.6),
				opacity: 0.4,
			});
		}
	});
}

/** Stamping text across every page; without text it is a problem that asks for the text. */
export const commands: Commands = {
	"document.watermark": {
		run({ text }) {
			const value = typeof text === "string" ? text.trim() : "";
			const missing = t("watermark.missing");
			setProblem(value === "" ? missing : null);
			if (value === "") throw new Error(missing);
			addWatermark(value);
		},
	},
};

const [watermarkDialog, setWatermarkDialog] = createSignal<HTMLDialogElement>();

export { setWatermarkDialog, watermarkDialog };

/** Opens the Add watermark dialog. */
export function openWatermarkDialog(): void {
	watermarkDialog()?.showModal();
}
