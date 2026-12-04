import type { Openware } from "@openware/tool-sdk";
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

/** Adds the pages of the chosen PDFs after the last page; the first starts a document if none is open. */
export async function addPdfs(openware: Openware): Promise<void> {
	const files = await openware.files.open({ accept: PDF, multiple: true });
	for (const file of files) {
		const data = new Uint8Array(file.data);
		const source: number = newKey("file");
		const added = await readPdf(file.name, source, data);
		if (documentName() === "") openDocument(file.name, added);
		else changePages([...pages(), ...added]);
		addSources(new Map([[source, data]]));
	}
}
