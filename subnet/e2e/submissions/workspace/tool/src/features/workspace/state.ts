import type { Openware } from "@openware/tool-sdk";
import type { HeadlessSession, PdfState } from "@openware/tool-sdk/headless";
import type { Commands } from "../../model/commands.ts";
import {
	addSources,
	type DocumentPage,
	newKey,
	openDocument,
	pages,
} from "../../model/document.ts";
import { clearProblem, reportProblem } from "../../model/problem.ts";
import { readPdf } from "../../model/read-pdf.ts";
import {
	clearSelection,
	selectAll,
	selectOnly,
	selectRange,
	toggleSelected,
} from "../../model/selection.ts";

const PDF = [".pdf", "application/pdf"];

/** Opens the PDF in `data` as the document, with no page selected. A file that is not a readable
 * PDF is a problem: the workspace shows it, keeps the open document, and the promise rejects. */
export async function openPdf(name: string, data: Uint8Array): Promise<void> {
	const source = newKey("file");
	let read: DocumentPage[];
	try {
		read = await readPdf(name, source, data);
	} catch {
		const message = `${name} is not a readable PDF.`;
		reportProblem(message);
		throw new Error(message);
	}
	openDocument(name, read);
	addSources(new Map([[source, data]]));
	clearSelection();
	clearProblem();
}

/** Opening a PDF into the workspace and saving the document, through the interface's session. */
export function createWorkspaceActions(openware: Openware, session: HeadlessSession<PdfState>) {
	return {
		async open(): Promise<void> {
			const [file] = await openware.files.open({ accept: PDF });
			if (file === undefined) return;
			// The workspace shows a file it cannot read as an alert.
			await session
				.open([{ name: file.name, bytes: new Uint8Array(file.data) }])
				.catch(() => undefined);
		},
		async save(): Promise<void> {
			const file = await session.save();
			await openware.files.save({ name: file.name, type: "application/pdf", data: file.bytes });
		},
	};
}

/** How pages.select changes the selection, by its mode. */
const SELECT = new Map<string, (keys: readonly string[], key: string) => void>([
	["single", (_keys, key) => selectOnly(key)],
	["range", selectRange],
	["toggle", (_keys, key) => toggleSelected(key)],
]);

/** Selecting pages, for the headless session. */
export const commands: Commands = {
	"pages.select": {
		run({ position, mode = "single" }) {
			const keys = pages().map((page) => page.key);
			const key = keys[Number(position) - 1];
			const select = SELECT.get(String(mode));
			if (key === undefined) throw new Error(`There is no page at position ${String(position)}.`);
			if (select === undefined) throw new Error(`${String(mode)} is not a selection mode.`);
			select(keys, key);
		},
	},
	"pages.select-all": { run: () => selectAll(pages().map((page) => page.key)) },
};
