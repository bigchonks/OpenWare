import type { HeadlessFile } from "@suite/tool-sdk/headless";
import type { Commands } from "../../model/commands.ts";
import { documentName, pages, sources } from "../../model/document.ts";
import { selected } from "../../model/selection.ts";
import { toPdf } from "../../model/to-pdf.ts";
import { extractName } from "./logic/extract-name.ts";

/** Whether a page is selected to extract. */
export function canExtract(): boolean {
	return selected().size > 0;
}

/** A PDF of the selected pages in document order, named after the document. */
export async function extractSelected(): Promise<HeadlessFile> {
	const chosen = pages().filter((page) => selected().has(page.key));
	return { name: extractName(documentName()), bytes: await toPdf(chosen, sources()) };
}

/** Extract selected pages, for the headless session. */
export const commands: Commands = {
	"file.extract": { run: extractSelected, enabled: canExtract },
};
