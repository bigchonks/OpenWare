import type { HeadlessFile } from "@openware/tool-sdk/headless";
import type { Commands } from "../../model/commands.ts";
import {
	addSources,
	changePages,
	documentName,
	newKey,
	openDocument,
	pages,
} from "../../model/document.ts";
import { readPdf } from "../../model/read-pdf.ts";

/** Adds the pages of each file after the last page; the first starts a document if none is open. */
async function addFiles(files: readonly HeadlessFile[]): Promise<void> {
	for (const file of files) {
		const source = newKey("file");
		const added = await readPdf(file.name, source, file.bytes);
		if (documentName() === "") openDocument(file.name, added);
		else changePages([...pages(), ...added]);
		addSources(new Map([[source, file.bytes]]));
	}
}

/** Add PDFs, for the headless session. */
export const commands: Commands = {
	"file.add-pdfs": { run: ({ files = [] }) => addFiles(files as readonly HeadlessFile[]) },
};
