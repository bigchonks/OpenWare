import type { HeadlessFile } from "@openware/tool-sdk/headless";
import { PDFDocument } from "pdf-lib";
import type { Commands } from "../../model/command.ts";
import { appendDocument, setProblem } from "../../model/document.ts";
import { t } from "../../text.ts";

let chooser: HTMLInputElement | undefined;

/** Remembers the file input that Add images clicks. */
export function setImagesChooser(input: HTMLInputElement): void {
	chooser = input;
}

/** Opens the file chooser for the images to add. */
export function requestImages(): void {
	chooser?.click();
}

/** A one-page PDF of a PNG (told by its first byte) or JPEG image, with the image's shape. */
async function imagePdf(bytes: Uint8Array): Promise<Uint8Array> {
	const pdf = await PDFDocument.create();
	const image = bytes[0] === 0x89 ? await pdf.embedPng(bytes) : await pdf.embedJpg(bytes);
	const page = pdf.addPage([image.width, image.height]);
	page.drawImage(image, { x: 0, y: 0, width: image.width, height: image.height });
	return pdf.save();
}

async function addImage(file: HeadlessFile): Promise<void> {
	await appendDocument(file.name, await imagePdf(file.bytes));
}

/** Adds each image in `files` as a page after the last page, starting a document when none is
 * open, and names unreadable ones in an alert. */
async function addImages(files: readonly HeadlessFile[]): Promise<void> {
	const failed: string[] = [];
	for (const file of files) {
		await addImage(file).catch(() => failed.push(file.name));
	}
	const name = failed.join(", ");
	setProblem(failed.length === 0 ? null : t("problem.not-image", { name }));
}

/** Adding PNG and JPEG images as pages. */
export const commands: Commands = {
	"file.add-images": { run: ({ files }) => addImages(Array.isArray(files) ? files : []) },
};
