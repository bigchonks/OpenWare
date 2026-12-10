import type { Openware } from "@openware/tool-sdk";
import type { HeadlessFile, HeadlessSession } from "@openware/tool-sdk/headless";
import { zipSync } from "fflate";
import { type Commands, pageAction } from "../../model/command.ts";
import { buildPdf, documentName, pages, selection } from "../../model/document.ts";
import { baseName } from "./logic/base-name.ts";
import { pageFileName } from "./logic/page-file-name.ts";

/** A PDF of the selected pages in document order; the document stays as it is. */
async function extractSelected(): Promise<HeadlessFile> {
	const chosen = selection();
	const bytes = await buildPdf(pages().filter((page) => chosen.has(page.id)));
	return { name: `${baseName(documentName() ?? "document")}-extract.pdf`, bytes };
}

/** A ZIP with one PDF per page, named after the document and the page's position. */
async function splitPages(): Promise<HeadlessFile> {
	const name = documentName() ?? "document";
	const entries: Record<string, Uint8Array> = {};
	for (const [index, page] of pages().entries()) {
		entries[pageFileName(name, index + 1)] = await buildPdf([page]);
	}
	return { name: `${baseName(name)}.zip`, bytes: zipSync(entries) };
}

/** Runs command `id` with `args` through `session` and downloads the PDF or ZIP it resolves with. */
export async function downloadResult(
	openware: Openware,
	session: HeadlessSession,
	id: string,
	args?: Record<string, unknown>,
) {
	const file = (await session.run(id, args)) as HeadlessFile | undefined;
	if (file === undefined) return;
	const type = file.name.endsWith(".zip") ? "application/zip" : "application/pdf";
	await openware.files.save({ name: file.name, data: file.bytes, type });
}

/** Making new files from the document's pages, leaving the document as it is. */
export const commands: Commands = {
	"file.extract": pageAction(extractSelected),
	"file.split": { run: splitPages, disabled: () => documentName() === null },
};
