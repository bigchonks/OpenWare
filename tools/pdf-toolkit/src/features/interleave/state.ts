import type { HeadlessFile } from "@openware/tool-sdk/headless";
import type { Commands } from "../../model/command.ts";
import { arrangePages, documentName, loadPages, setProblem } from "../../model/document.ts";
import { t } from "../../text.ts";
import { interleave } from "./logic/interleave.ts";

let chooser: HTMLInputElement | undefined;

/** Remembers the file input that Interleave PDF clicks. */
export function setInterleaveChooser(input: HTMLInputElement): void {
	chooser = input;
}

/** Opens the file chooser for the PDF to interleave. */
export function requestInterleave(): void {
	chooser?.click();
}

/** Alternates the pages of `file` with the document's, starting with the document's first page.
 * A file that cannot be read is a problem: an alert names it and the promise rejects. */
async function interleaveFile(file: HeadlessFile): Promise<void> {
	try {
		const added = await loadPages(file.name, file.bytes);
		arrangePages((current) => interleave(current, added));
		setProblem(null);
	} catch {
		const message = t("problem.not-pdf", { name: file.name });
		setProblem(message);
		throw new Error(message);
	}
}

/** Interleaving the pages of another PDF with the open document's. */
export const commands: Commands = {
	"file.interleave": {
		run: ({ file }) => interleaveFile(file as HeadlessFile),
		disabled: () => documentName() === null,
	},
};
