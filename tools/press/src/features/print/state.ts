import type { PressPrinted } from "@openware/tool-sdk/headless";
import { createSignal } from "solid-js";
import { changesIn } from "../../model/changes.ts";
import { type Arguments, Cancelled, type Command, type Commands } from "../../model/command.ts";
import { currentDocument, documentName, problem, setProblem } from "../../model/document.ts";
import { withoutExtension } from "../../model/file-name.ts";
import type { MenuAction } from "../../model/menu-action.ts";
import { cancelPdfJob, pdfProgress, runPdfJob } from "../../model/pdf-job.ts";
import { type PageSettings, pageSettings } from "../../model/pdf-settings.ts";
import type { Host } from "../../model/write-file.ts";
import { t } from "../../text.ts";

/** What a printed PDF holds besides its pages, as Export to PDF has it at first. */
const USUAL_PARTS = { properties: true, tags: true, bookmarks: false } as const;

/** Whether the Print dialog is open. */
const [printing, setPrinting] = createSignal(false);
/** Whether Openware is opening the browser's print dialog on the pages. */
const [isHandingOver, setIsHandingOver] = createSignal(false);

export { isHandingOver, printing };

/** Makes the PDF that goes to the printer. The interface hands it over, as a session has no platform. */
async function print(args: Arguments): Promise<PressPrinted> {
	const name = `${withoutExtension(documentName())}.pdf`;
	const { bytes, sheets } = await runPdfJob({ ...pageSettings(args), ...USUAL_PARTS });
	return { name, bytes, pages: sheets };
}

const filePrint: Command = {
	run: print,
	dialog: (typed) => ({ ...pageSettings(typed) }),
};

export const commands: Commands = { "file.print": filePrint };

/** Whether the document holds tracked changes or comments, which can be left out. */
export function hasMarkup(): boolean {
	const document = currentDocument();
	return document.comments.length > 0 || changesIn(document).length > 0;
}

/** Closes the dialog, and stops the pages that it is making. */
export function cancelPrint(): void {
	cancelPdfJob();
	setPrinting(false);
}

/** Hands a PDF to Openware, which opens the browser's print dialog on it. */
async function handOver({ openware }: Host, { name, bytes }: PressPrinted): Promise<void> {
	setIsHandingOver(true);
	try {
		await openware.files.print({ name, data: bytes });
	} finally {
		setIsHandingOver(false);
	}
}

/** Prints with the settings chosen in the dialog, which stays open on a problem with them and closes before the browser's opens. */
export async function acceptPrint(host: Host, settings: PageSettings): Promise<void> {
	if (pdfProgress() !== null) return;
	try {
		const printed = await host.session.run("file.print", { ...settings });
		setPrinting(false);
		await handOver(host, printed as PressPrinted);
	} catch (error) {
		if (error instanceof Cancelled || problem() !== null) return;
		setProblem(t("problem.cannot-print", { file: documentName() }));
	}
}

/** The Print item of the File menu. */
export function printAction(): MenuAction {
	return {
		label: t("print.menu"),
		shortcuts: ["Ctrl+P", "Ctrl+F2", "Ctrl+Shift+F12", "Ctrl+Alt+I"],
		run: () => void setPrinting(true),
	};
}
