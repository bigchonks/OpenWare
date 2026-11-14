import type { Suite } from "@suite/tool-sdk";
import type { HeadlessFile } from "@suite/tool-sdk/headless";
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

const PDF = [".pdf", "application/pdf"];

/** Adds the pages of each file after the last page; the first starts a document if none is open. */
export async function addFiles(files: readonly HeadlessFile[]): Promise<void> {
	for (const file of files) {
		const source = newKey("file");
		const added = await readPdf(file.name, source, file.bytes);
		if (documentName() === "") openDocument(file.name, added);
		else changePages([...pages(), ...added]);
		addSources(new Map([[source, file.bytes]]));
	}
}

/** Adds the pages of the PDFs the user chooses. */
export async function addPdfs(suite: Suite): Promise<void> {
	const files = await suite.files.open({ accept: PDF, multiple: true });
	await addFiles(files.map((file) => ({ name: file.name, bytes: new Uint8Array(file.data) })));
}

/** Add PDFs, for the headless session. */
export const commands: Commands = {
	"file.add-pdfs": { run: ({ files = [] }) => addFiles(files as readonly HeadlessFile[]) },
};
