import type { HeadlessFile } from "@openware/tool-sdk/headless";
import type { Commands } from "../../model/command.ts";
import { appendDocument, setProblem } from "../../model/document.ts";
import { t } from "../../text.ts";

let picker: HTMLInputElement | undefined;

/** Remembers the file input that Add PDFs clicks. */
export function setMergePicker(input: HTMLInputElement): void {
	picker = input;
}

/** Opens the file chooser for the PDFs to add. */
export function requestMerge(): void {
	picker?.click();
}

/** Adds the pages of each PDF in `files`, in order, after the last page, starting a document
 * when none is open. A file that cannot be read is a problem: the other files are still added,
 * an alert names it and the promise rejects. */
async function addPdfs(files: readonly HeadlessFile[]): Promise<void> {
	const unreadable: string[] = [];
	for (const file of files) {
		await appendDocument(file.name, file.bytes).catch(() => unreadable.push(file.name));
	}
	const name = unreadable.join(", ");
	const message = unreadable.length > 0 ? t("problem.not-pdf", { name }) : null;
	setProblem(message);
	if (message !== null) throw new Error(message);
}

/** Adding the pages of more PDFs to the document. */
export const commands: Commands = {
	"file.add-pdfs": { run: ({ files }) => addPdfs(Array.isArray(files) ? files : []) },
};
