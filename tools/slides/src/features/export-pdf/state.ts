import type { Openware } from "@openware/tool-sdk";
import type { HeadlessSession, SlidesPrinted } from "@openware/tool-sdk/headless";
import { createSignal } from "solid-js";
import { choice, numberFrom, optionalFlag, optionalText } from "../../model/arguments.ts";
import type { Arguments } from "../../model/command.ts";
import {
	currentPosition,
	documentPackage,
	isSelected,
	problem,
	setProblem,
	slides,
} from "../../model/document.ts";
import { baseName, fileNameOf } from "../../model/file-name.ts";
import { cancelPdf, pdfProgress, runPdfJob } from "../../model/pdf-job.ts";
import type { DrawnSlide } from "../../model/presentation.ts";
import { askedSheets, type SheetSettings } from "../../model/sheet-arguments.ts";
import { suggestedName } from "../../model/suggested-name.ts";
import type { PdfOptions } from "../../model/write-pdf.ts";
import { t } from "../../text.ts";

/** Which slides an export holds. */
export const RANGES = ["all", "current", "selection", "slides"] as const;
type Range = (typeof RANGES)[number];

/** The slides an export holds, `from` and `to` counting from 1. */
interface SlideRange {
	readonly range: Range;
	readonly from: number;
	readonly to: number;
}

/** What the Export to PDF dialog holds. */
export type ExportSettings = SlideRange &
	SheetSettings &
	Pick<PdfOptions, "properties" | "tags"> & {
		readonly name: string;
	};

/** The first and last slide that arguments ask for. Throws when there are no such slides, naming the dialog's field. */
function askedSlides(args: Arguments): Pick<SlideRange, "from" | "to"> {
	const most = Math.max(1, slides().length);
	const asked = (label: string, value: unknown, least: number) =>
		numberFrom({ [label]: value }, label, { least, most });
	const from = asked(t("export-pdf.from"), args.from ?? 1, 1);
	return { from, to: asked(t("export-pdf.to"), args.to ?? most, from) };
}

/** The settings that arguments ask for, but for the name. Throws when they hold anything else. */
function askedSettings(args: Arguments): Omit<ExportSettings, "name"> {
	return {
		range: choice(args, "range", { choices: RANGES, usual: "all" }),
		...askedSlides(args),
		...askedSheets(args),
		properties: optionalFlag(args, "properties") ?? true,
		tags: optionalFlag(args, "tags") ?? true,
	};
}

/** The positions of the slides in a range, from 1. A slide that is current or selected is in it even while it is hidden. */
function positionsIn({ range, from, to, hidden }: Omit<ExportSettings, "name">): number[] {
	const isIn = {
		all: () => true,
		current: (position: number) => position === currentPosition(),
		selection: (_: number, slide: DrawnSlide) => isSelected(slide),
		slides: (position: number) => position >= from && position <= to,
	}[range];
	const leavesHidden = !hidden && (range === "all" || range === "slides");
	return slides().flatMap((slide, index) =>
		isIn(index + 1, slide) && !(leavesHidden && slide.hidden) ? [index + 1] : [],
	);
}

/** Whether the Export to PDF dialog is open. */
const [isExportOpen, setExportOpen] = createSignal(false);
/** The problem the dialog shows. */
const [exportProblem, setExportProblem] = createSignal<string | null>(null);

export { exportProblem, isExportOpen, pdfProgress as exportProgress };

/** Writes the open presentation as a PDF, which leaves it as it is and as unsaved as before. */
export async function exportPdf(options: Arguments): Promise<SlidesPrinted> {
	const pack = documentPackage();
	if (pack === null) throw new Error(t("problem.nothing-open"));
	const name = fileNameOf(optionalText(options, "name") ?? baseName(), "pdf");
	const settings = askedSettings(options);
	const positions = positionsIn(settings);
	if (positions.length === 0) throw new Error(t("problem.nothing-to-export"));
	const look = { colour: "colour", paper: "none" } as const;
	const { bytes, pages } = await runPdfJob(pack, { ...settings, ...look, positions });
	return { name, bytes, pages };
}

/** The values the Export to PDF dialog shows as it opens. */
export function exportSettings(): ExportSettings {
	return { ...askedSettings({}), name: `${suggestedName()}.pdf` };
}

/** Opens the Export to PDF dialog. */
export function openExportPdf(): void {
	setExportProblem(null);
	setExportOpen(true);
}

/** Closes the dialog, and stops the export it started. */
export function cancelExportPdf(): void {
	cancelPdf();
	setExportOpen(false);
}

/** What the interface exports with. */
export interface ExportHost {
	readonly openware: Pick<Openware, "files">;
	readonly session: HeadlessSession;
}

/** Does what the dialog's Export button does: saves the PDF and closes the dialog, which shows a problem itself and stays open while there is one. */
export async function submitExportPdf(
	{ openware, session }: ExportHost,
	settings: ExportSettings,
): Promise<void> {
	setExportProblem(null);
	try {
		const { name, bytes } = await session.save({ format: "pdf", ...settings });
		if (await openware.files.save({ name, data: bytes, type: "application/pdf" })) {
			setExportOpen(false);
		}
	} catch {
		if (isExportOpen()) setExportProblem(problem() ?? t("problem.cannot-export"));
		setProblem(null);
	}
}
