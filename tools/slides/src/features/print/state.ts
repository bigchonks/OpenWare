import type { Openware } from "@openware/tool-sdk";
import type { HeadlessSession, SlidesPrinted } from "@openware/tool-sdk/headless";
import { createSignal } from "solid-js";
import { choice, optionalText } from "../../model/arguments.ts";
import { COLOUR_MODES } from "../../model/colour-mode.ts";
import type { Arguments, Command, Commands } from "../../model/command.ts";
import { customShows } from "../../model/custom-shows.ts";
import {
	currentPosition,
	documentPackage,
	isSelected,
	problem,
	setProblem,
	slides,
} from "../../model/document.ts";
import { baseName, fileNameOf } from "../../model/file-name.ts";
import type { OfficePackage } from "../../model/package.ts";
import { PAPERS } from "../../model/paper.ts";
import { cancelPdf, runPdfJob } from "../../model/pdf-job.ts";
import { askedSheets, type SheetSettings } from "../../model/sheet-arguments.ts";
import { layOutSheets, type SheetOptions, type SheetSet } from "../../model/sheets.ts";
import { view } from "../../model/view.ts";
import { t } from "../../text.ts";
import { listedPositions } from "./logic/listed-positions.ts";

/** Which slides are printed. */
const RANGES = ["all", "current", "selection", "custom", "show"] as const;

/** What the Print dialog holds. */
export type PrintSettings = SheetSettings &
	Pick<SheetOptions, "colour" | "paper"> & {
		readonly range: (typeof RANGES)[number];
		/** The numbers typed for the range custom. */
		readonly slides: string;
		/** The name of the custom show for the range show. */
		readonly show: string;
	};

/** The settings that arguments ask for. Throws when they hold anything else. */
export function printSettings(args: Arguments = {}): PrintSettings {
	return {
		...askedSheets(args),
		range: choice(args, "range", { choices: RANGES, usual: "all" }),
		slides: optionalText(args, "slides") ?? "",
		show: optionalText(args, "show") ?? "",
		colour: choice(args, "colour", { choices: COLOUR_MODES, usual: "colour" }),
		paper: choice(args, "paper", { choices: PAPERS, usual: "none" }),
	};
}

/** The names of the custom shows of the open presentation. */
export function showNames(): string[] {
	const pack = documentPackage();
	return pack === null ? [] : customShows(pack).map(({ name }) => name);
}

/** The positions of a custom show's slides, in its order. Throws when there is no such show. */
function showPositions(pack: OfficePackage, name: string): number[] {
	const show = customShows(pack).find((each) => each.name === name);
	if (show === undefined) throw new Error(t("problem.no-custom-show", { name }));
	const positions = new Map(slides().map(({ path }, index) => [path, index + 1]));
	return show.slides.flatMap((path) => positions.get(path) ?? []);
}

/** The positions of the slides that slide numbers name. Throws when they hold anything else. */
function customPositions(numbers: string): number[] {
	const count = slides().length;
	const positions = listedPositions(numbers, count);
	if (positions === undefined) throw new Error(t("problem.slide-numbers", { count }));
	return positions;
}

/** The positions of the slides in the range, whether or not they are hidden. */
function rangePositions(pack: OfficePackage, settings: PrintSettings): number[] {
	switch (settings.range) {
		case "current":
			return [currentPosition() ?? []].flat();
		case "selection":
			return slides().flatMap((slide, index) => (isSelected(slide) ? [index + 1] : []));
		case "custom":
			return customPositions(settings.slides);
		case "show":
			return showPositions(pack, settings.show);
		default:
			return slides().map((_, index) => index + 1);
	}
}

/** The positions of the slides to print, in the order they are printed. Throws when there are none. */
function printedPositions(pack: OfficePackage, settings: PrintSettings): number[] {
	if (slides().length === 0) throw new Error(t("problem.nothing-to-print"));
	const { range } = settings;
	const keepsHidden = settings.hidden || range === "current" || range === "selection";
	const positions = rangePositions(pack, settings).filter(
		(position) => keepsHidden || slides()[position - 1]?.hidden === false,
	);
	if (positions.length === 0) throw new Error(t("problem.nothing-to-print"));
	return positions;
}

/** The open presentation. Throws when there is none. */
function openPackage(): OfficePackage {
	const pack = documentPackage();
	if (pack === null) throw new Error(t("problem.nothing-to-print"));
	return pack;
}

/** Makes the PDF that goes to the printer, which leaves the presentation as it is and as unsaved as before. */
async function print(args: Arguments): Promise<SlidesPrinted> {
	const settings = printSettings(args);
	const pack = openPackage();
	const positions = printedPositions(pack, settings);
	const name = fileNameOf(baseName(), "pdf");
	const { bytes, pages } = await runPdfJob(pack, {
		...settings,
		positions,
		properties: true,
		tags: true,
	});
	return { name, bytes, pages };
}

/** What is wrong with the settings, or null when the pages they give can be printed. */
export function settingsProblem(settings: PrintSettings): string | null {
	try {
		printedPositions(openPackage(), settings);
		return null;
	} catch (error) {
		return error instanceof Error ? error.message : t("problem.cannot-print");
	}
}

/** The pages as they print, for the preview. Rejects while the settings have a problem. */
export async function previewSheets(settings: PrintSettings): Promise<SheetSet> {
	const pack = openPackage();
	return layOutSheets(pack, { ...settings, positions: printedPositions(pack, settings) });
}

/** Whether the Print dialog is open. */
const [isPrintOpen, setPrintOpen] = createSignal(false);
/** What kept the pages from the printer the last time, which the dialog shows. */
const [printProblem, setPrintProblem] = createSignal<string | null>(null);

export { isPrintOpen, printProblem };

/** Opens the Print dialog. */
export function openPrint(): void {
	setPrintProblem(null);
	setPrintOpen(true);
}

/** Closes the dialog, and stops the pages it was making. */
export function closePrint(): void {
	cancelPdf();
	setPrintOpen(false);
}

/** What the interface prints with. */
export interface PrintHost {
	readonly openware: Pick<Openware, "files">;
	readonly session: HeadlessSession;
}

/** Does what the dialog's Print button does: hands the pages to Openware, which opens the browser's print dialog, and closes this one. A problem shows in the dialog, which then stays open. */
export async function submitPrint(
	{ openware, session }: PrintHost,
	settings: PrintSettings,
): Promise<void> {
	setPrintProblem(null);
	try {
		const { name, bytes } = (await session.run("file.print", { ...settings })) as SlidesPrinted;
		await openware.files.print({ name, data: bytes });
		setPrintOpen(false);
	} catch {
		if (isPrintOpen()) setPrintProblem(problem() ?? t("problem.cannot-print"));
		setProblem(null);
	}
}

const printing: Command = {
	run: print,
	disabled: () => view() === "slide-master",
	dialog: (typed) => ({ ...printSettings(typed) }),
};

export const commands: Commands = { "file.print": printing };
