import type { HeadlessFile } from "@openware/tool-sdk/headless";
import { createSignal } from "solid-js";
import { optionalFlag, optionalText } from "../../model/arguments.ts";
import type { Arguments } from "../../model/command.ts";
import { documentName } from "../../model/document.ts";
import { checkFileName, withoutExtension } from "../../model/file-name.ts";
import type { MenuAction } from "../../model/menu-action.ts";
import { cancelPdfJob, pdfProgress, runPdfJob } from "../../model/pdf-job.ts";
import { type PdfSettings, pageSettings, USUAL_PARTS } from "../../model/pdf-settings.ts";
import { type Host, writeFile } from "../../model/write-file.ts";
import { t } from "../../text.ts";

/** What the Export to PDF dialog holds. */
export interface ExportSettings extends PdfSettings {
	/** The file's name without its extension. */
	readonly name: string;
	readonly format: "pdf";
}

/** The settings that options give, those left out as the dialog opens with them. */
export function exportSettings(options: Arguments): ExportSettings {
	return {
		name: optionalText(options, "name") ?? withoutExtension(documentName()),
		format: "pdf",
		...pageSettings(options),
		properties: optionalFlag(options, "properties") ?? USUAL_PARTS.properties,
		tags: optionalFlag(options, "tags") ?? USUAL_PARTS.tags,
		bookmarks: optionalFlag(options, "bookmarks") ?? USUAL_PARTS.bookmarks,
	};
}

/** Whether the Export to PDF dialog is open. */
const [exporting, setExporting] = createSignal(false);

export { exporting, pdfProgress as progress };

/** Makes a PDF of the document, which keeps its own name and type. */
export async function exportPdf(options: Arguments): Promise<HeadlessFile> {
	const { name, format: _, ...settings } = exportSettings(options);
	checkFileName(name);
	const { bytes } = await runPdfJob(settings);
	return { name: `${name}.pdf`, bytes };
}

/** Closes the dialog, and stops the export that it is making. */
export function cancelExport(): void {
	cancelPdfJob();
	setExporting(false);
}

/** Exports with the settings chosen in the dialog, which stays open on a problem. */
export async function acceptExport(host: Host, settings: ExportSettings): Promise<void> {
	if (pdfProgress() !== null) return;
	if (await writeFile(host, { ...settings }, "application/pdf")) setExporting(false);
}

/** The Export item of the File menu. */
export function exportAction(): MenuAction {
	const pdf: MenuAction = { label: t("export.pdf"), run: () => void setExporting(true) };
	return { label: t("export.menu"), submenu: [pdf] };
}
