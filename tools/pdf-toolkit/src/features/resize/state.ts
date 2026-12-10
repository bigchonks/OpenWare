import type { PDFDocument } from "pdf-lib";
import { createSignal } from "solid-js";
import type { Commands } from "../../model/command.ts";
import { addSaveStep } from "../../model/document.ts";
import { fitScale } from "./logic/fit-scale.ts";

/** The page sizes the user can choose, in points. */
export const pageSizes = {
	A4: [595, 842],
	A5: [420, 595],
	Letter: [612, 792],
} as const satisfies Record<string, readonly [number, number]>;

export type PageSizeName = keyof typeof pageSizes;

/** Makes Save PDF give every page the size `name`, scaling its content to fit. */
function resizePages(name: PageSizeName): void {
	const target = pageSizes[name];
	addSaveStep("resize", async (output: PDFDocument) => {
		for (const pdfPage of output.getPages()) {
			const scale = fitScale(pdfPage.getWidth(), pdfPage.getHeight(), target);
			pdfPage.scaleContent(scale, scale);
			pdfPage.setSize(target[0], target[1]);
		}
	});
}

/** Resizing every page to one of the page sizes, by its name. */
export const commands: Commands = {
	"document.resize": {
		run({ size }) {
			const name = String(size);
			if (!Object.hasOwn(pageSizes, name)) throw new Error(`${name} is not a page size.`);
			resizePages(name as PageSizeName);
		},
	},
};

const [dialog, setDialog] = createSignal<HTMLDialogElement>();

export { dialog, setDialog };

/** Opens the Resize pages dialog. */
export function openResizeDialog(): void {
	dialog()?.showModal();
}
