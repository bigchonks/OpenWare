import type { HeadlessFile } from "@openware/tool-sdk/headless";
import { createSignal } from "solid-js";
import { optionalFlag, optionalText } from "../../model/arguments.ts";
import { type Arguments, Cancelled } from "../../model/command.ts";
import { documentName, selection } from "../../model/document.ts";
import { checkFileName, withoutExtension } from "../../model/file-name.ts";
import { makePdf } from "../../model/make-pdf.ts";
import type { MenuAction } from "../../model/menu-action.ts";
import { type PdfSettings, pageSettings } from "../../model/pdf-settings.ts";
import { isEmpty } from "../../model/selection.ts";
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
		properties: optionalFlag(options, "properties") ?? true,
		tags: optionalFlag(options, "tags") ?? true,
		bookmarks: optionalFlag(options, "bookmarks") ?? false,
	};
}

/** How many pages of an export are drawn, or null while none is made. */
const [progress, setProgress] = createSignal<{ done: number; count: number } | null>(null);
/** Whether the Export to PDF dialog is open. */
const [exporting, setExporting] = createSignal(false);
let isCancelled = false;

export { exporting, progress };

/** Makes a PDF of the document, which keeps its own name and type. */
export async function exportPdf(options: Arguments): Promise<HeadlessFile> {
	const { name, format: _, ...settings } = exportSettings(options);
	checkFileName(name);
	isCancelled = false;
	setProgress({ done: 0, count: 1 });
	try {
		const bytes = await makePdf(settings, (done, count) => {
			if (isCancelled) throw new Cancelled();
			setProgress({ done, count });
		});
		if (isCancelled) throw new Cancelled();
		return { name: `${name}.pdf`, bytes };
	} finally {
		setProgress(null);
	}
}

/** Whether something is selected, which can be exported alone. */
export function hasSelection(): boolean {
	const selected = selection();
	return selected.kind !== "text" || !isEmpty(selected);
}

/** Closes the dialog, and stops the export that it is making. */
export function cancelExport(): void {
	isCancelled = true;
	setExporting(false);
}

/** Exports with the settings chosen in the dialog, which stays open on a problem. */
export async function acceptExport(host: Host, settings: ExportSettings): Promise<void> {
	if (progress() !== null) return;
	if (await writeFile(host, { ...settings }, "application/pdf")) setExporting(false);
}

/** The Export item of the File menu. */
export function exportAction(): MenuAction {
	const pdf: MenuAction = { label: t("export.pdf"), run: () => void setExporting(true) };
	return { label: t("export.menu"), submenu: [pdf] };
}
