import type { Openware } from "@openware/tool-sdk";
import type { HeadlessFile, HeadlessSession } from "@openware/tool-sdk/headless";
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
import { HANDOUT_COUNTS, type HandoutCount } from "../../model/pdf-slide-sheets.ts";
import type { DrawnSlide } from "../../model/presentation.ts";
import { suggestedName } from "../../model/suggested-name.ts";
import { PDF_CONTENTS, type PdfOptions, writePdf } from "../../model/write-pdf.ts";
import { t } from "../../text.ts";

/** Which slides an export holds. */
export const RANGES = ["all", "current", "selection", "slides"] as const;
type Range = (typeof RANGES)[number];

/** The slides an export holds, `from` and `to` counting from 1. */
interface SlideRange {
	readonly range: Range;
	readonly from: number;
	readonly to: number;
	/** Whether hidden slides are among those of a range that is not chosen slide by slide. */
	readonly hidden: boolean;
}

/** What the Export to PDF dialog holds. */
export type ExportSettings = SlideRange &
	Omit<PdfOptions, "positions"> & {
		readonly name: string;
	};

/** How many slides a handout's page has when nobody says. */
const USUAL_COUNT = 6;

/** The first and last slide that arguments ask for. Throws when there are no such slides, naming the dialog's field. */
function askedSlides(args: Arguments): Pick<SlideRange, "from" | "to"> {
	const most = Math.max(1, slides().length);
	const asked = (label: string, value: unknown, least: number) =>
		numberFrom({ [label]: value }, label, { least, most });
	const from = asked(t("export-pdf.from"), args.from ?? 1, 1);
	return { from, to: asked(t("export-pdf.to"), args.to ?? most, from) };
}

/** How many slides of a handout arguments ask for on a page. Throws when no handout has as many. */
function askedCount({ perPage = USUAL_COUNT }: Arguments): HandoutCount {
	const count = HANDOUT_COUNTS.find((each) => each === perPage);
	if (count !== undefined) return count;
	throw new Error(t("problem.choice", { name: "perPage", choices: HANDOUT_COUNTS.join(", ") }));
}

/** The settings that arguments ask for, but for the name. Throws when they hold anything else. */
function askedSettings(args: Arguments): Omit<ExportSettings, "name"> {
	const flag = (name: string, usual: boolean) => optionalFlag(args, name) ?? usual;
	return {
		range: choice(args, "range", { choices: RANGES, usual: "all" }),
		...askedSlides(args),
		hidden: flag("hidden", false),
		what: choice(args, "what", { choices: PDF_CONTENTS, usual: "slides" }),
		perPage: askedCount(args),
		order: choice(args, "order", { choices: ["horizontal", "vertical"], usual: "horizontal" }),
		frame: flag("frame", false),
		comments: flag("comments", false),
		properties: flag("properties", true),
		tags: flag("tags", true),
	};
}

/** The positions of the slides in a range, from 1. A slide that is current or selected is in it even while it is hidden. */
function positionsIn({ range, from, to, hidden }: SlideRange): number[] {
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

/** How far an export is. */
interface ExportProgress {
	readonly drawn: number;
	readonly total: number;
}

/** How far the running export is, or null while none runs. */
const [exportProgress, setExportProgress] = createSignal<ExportProgress | null>(null);
/** Whether the Export to PDF dialog is open. */
const [isExportOpen, setExportOpen] = createSignal(false);
/** The problem the dialog shows. */
const [exportProblem, setExportProblem] = createSignal<string | null>(null);

export { exportProblem, exportProgress, isExportOpen };

/** Whether the running export was cancelled. */
let isCancelled = false;

/** Shows how far the export is and lets the window answer meanwhile. Rejects once the export is cancelled. */
async function showProgress(drawn: number, total: number): Promise<void> {
	setExportProgress({ drawn, total });
	await new Promise((resolve) => {
		setTimeout(resolve, 0);
	});
	if (isCancelled) throw new Error(t("export-pdf.cancelled"));
}

/** Writes the open presentation as a PDF, which leaves it as it is and as unsaved as before. */
export async function exportPdf(options: Arguments): Promise<HeadlessFile> {
	const pack = documentPackage();
	if (pack === null) throw new Error(t("problem.nothing-open"));
	const name = fileNameOf(optionalText(options, "name") ?? baseName(), "pdf");
	const settings = askedSettings(options);
	const positions = positionsIn(settings);
	if (positions.length === 0) throw new Error(t("problem.nothing-to-export"));
	isCancelled = false;
	try {
		const bytes = await writePdf(pack, { ...settings, positions }, showProgress);
		return { name, bytes };
	} finally {
		setExportProgress(null);
	}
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
	isCancelled = true;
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
