import type { Openware } from "@openware/tool-sdk";
import type { HeadlessSession } from "@openware/tool-sdk/headless";
import { createSignal } from "solid-js";
import { type Commands, pageAt } from "../../model/command.ts";
import {
	documentName,
	openDocument,
	type SelectMode,
	selectAll,
	selectPage,
	setProblem,
} from "../../model/document.ts";
import { t } from "../../text.ts";

const MODES: readonly string[] = ["single", "range", "toggle"];

const [several, setSeveral] = createSignal(false);

/** Whether Select Several is on, so that a tap adds a page to the selection or removes it. */
export { several };

let chooser: HTMLInputElement | undefined;

/** Remembers the file input that Open PDF clicks. */
export function setChooser(input: HTMLInputElement): void {
	chooser = input;
}

/** Opens the file chooser for one PDF. */
export function requestOpen(): void {
	chooser?.click();
}

/** Turns Select Several on or off. */
export function toggleSeveral(): void {
	setSeveral(!several());
}

/** Opens the PDF `name`, whose bytes are `data`, as the document. A file that cannot be read is a
 * problem: an alert names it, the open document stays as it was and the promise rejects. */
export async function openPdf(name: string, data: Uint8Array): Promise<void> {
	try {
		await openDocument(name, data);
	} catch {
		const message = t("problem.not-pdf", { name });
		setProblem(message);
		throw new Error(message);
	}
	setProblem(null);
}

/** Downloads the document as the session saves it, with every change. */
export async function saveDocument(openware: Openware, session: HeadlessSession): Promise<void> {
	const file = await session.save();
	await openware.files.save({ name: file.name, data: file.bytes, type: "application/pdf" });
}

/** Selecting pages, as a click on a page and Control and A do. */
export const commands: Commands = {
	"pages.select": {
		run({ position, mode = "single" }) {
			const page = pageAt(position);
			if (!MODES.includes(String(mode)))
				throw new Error(`${String(mode)} is not a selection mode.`);
			selectPage(page.id, mode as SelectMode);
		},
	},
	"pages.select-all": { run: selectAll, disabled: () => documentName() === null },
};
