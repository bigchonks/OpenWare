import type { HeadlessFile } from "@openware/tool-sdk/headless";
import { zipSync } from "fflate";
import type { Commands } from "../../model/commands.ts";
import { documentName, pages, sources } from "../../model/document.ts";
import { selected } from "../../model/selection.ts";
import { toPdf } from "../../model/to-pdf.ts";
import { extractName } from "./logic/extract-name.ts";
import { pageFileName } from "./logic/page-file-name.ts";

/** Whether a page is selected to extract. */
export function canExtract(): boolean {
	return selected().size > 0;
}

/** Whether the document has pages to split. */
export function canSplit(): boolean {
	return pages().length > 0;
}

/** A PDF of the selected pages in document order, named after the document. */
async function extractSelected(): Promise<HeadlessFile> {
	const chosen = pages().filter((page) => selected().has(page.key));
	return { name: extractName(documentName()), bytes: await toPdf(chosen, sources()) };
}

/** A ZIP with one PDF per page, each named after the document and the page's position. */
async function splitEveryPage(): Promise<HeadlessFile> {
	const name = documentName();
	const entries: Record<string, Uint8Array> = {};
	for (const [index, page] of pages().entries())
		entries[pageFileName(name, index + 1)] = await toPdf([page], sources());
	return { name: `${name.replace(/\.pdf$/i, "")}-pages.zip`, bytes: zipSync(entries) };
}

/** Extract selected pages and split into single pages, for the headless session. */
export const commands: Commands = {
	"file.extract": { run: extractSelected, enabled: canExtract },
	"file.split": { run: splitEveryPage, enabled: canSplit },
};
