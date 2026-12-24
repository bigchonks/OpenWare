import type { Openware } from "@openware/tool-sdk";
import type { HeadlessFile, HeadlessSession } from "@openware/tool-sdk/headless";
import { createSignal } from "solid-js";
import { choice, optionalText } from "../../model/arguments.ts";
import type { Arguments, Command, Commands } from "../../model/command.ts";
import {
	documentName,
	documentPackage,
	hasFile,
	markSaved,
	problem,
	saveRecord,
	setProblem,
	slides,
	takeBackSave,
} from "../../model/document.ts";
import {
	contentTypeOf,
	type OfficePackage,
	withContentType,
	writePackage,
} from "../../model/package.ts";
import { mainPart } from "../../model/presentation.ts";
import { view, withSavedView } from "../../model/view.ts";
import { t } from "../../text.ts";
import { isFileName } from "./logic/is-file-name.ts";
import { nameFromTitle } from "./logic/name-from-title.ts";

/** The types a presentation is saved as, each with its main part's content type. */
const MAIN_TYPES = {
	pptx: "application/vnd.openxmlformats-officedocument.presentationml.presentation.main+xml",
	potx: "application/vnd.openxmlformats-officedocument.presentationml.template.main+xml",
	ppsx: "application/vnd.openxmlformats-officedocument.presentationml.slideshow.main+xml",
} as const;

export type Format = keyof typeof MAIN_TYPES;

export const FORMATS: readonly Format[] = ["pptx", "potx", "ppsx"];
const EXTENSION = /\.(pptx|potx|ppsx)$/i;

/** The most characters a name may have before its extension: Openware saves names of at most 255. */
const MOST_CHARACTERS = 250;

/** The type the presentation was opened or last saved as. */
function currentFormat(pack: OfficePackage): Format {
	const type = contentTypeOf(pack, mainPart(pack));
	return FORMATS.find((format) => MAIN_TYPES[format] === type) ?? "pptx";
}

/** The package of the open presentation. Throws while none is open. */
function openPackage(): OfficePackage {
	const pack = documentPackage();
	if (pack === null) throw new Error(t("problem.nothing-open"));
	return pack;
}

/** The presentation's name without its extension. */
function baseName(): string {
	return documentName().replace(EXTENSION, "");
}

function fileName(base: string, format: Format): string {
	const name = base.replace(EXTENSION, "").trim();
	if (!isFileName(name, MOST_CHARACTERS)) {
		throw new Error(t("problem.file-name", { most: MOST_CHARACTERS }));
	}
	return `${name}.${format}`;
}

/** Writes the presentation under its name and type, or the ones `options` give, which it keeps from then on. */
export function savePresentation(options: Arguments): HeadlessFile {
	const pack = openPackage();
	const usual = currentFormat(pack);
	const format = choice(options, "format", { choices: FORMATS, usual });
	const name = fileName(optionalText(options, "name") ?? baseName(), format);
	const viewed = withSavedView(pack, view());
	const main = mainPart(viewed);
	const typed = format === usual ? viewed : withContentType(viewed, main, MAIN_TYPES[format]);
	const bytes = writePackage(typed);
	markSaved(name, typed);
	return { name, bytes };
}

/** The name File name opens with: the file's, or for a presentation never saved its first slide's title. */
function suggestedName(): string {
	const title = hasFile() ? "" : nameFromTitle(slides()[0]?.title ?? "");
	return title === "" ? baseName() : title;
}

/** What the Save As dialog holds. */
interface SaveSettings {
	readonly name: string;
	readonly format: Format;
}

/** The values the Save As dialog shows as it opens, then after `typed` is typed into it. */
export function saveSettings(typed: Arguments = {}): SaveSettings {
	const usual = currentFormat(openPackage());
	return {
		name: optionalText(typed, "name") ?? suggestedName(),
		format: choice(typed, "format", { choices: FORMATS, usual }),
	};
}

/** What the interface saves with. */
export interface SaveHost {
	readonly openware: Pick<Openware, "files">;
	readonly session: HeadlessSession;
}

/** Tells whoever opened the Save As dialog whether it saved, or null while the dialog is closed. */
const [saveAsAsked, setSaveAsAsked] = createSignal<((saved: boolean) => void) | null>(null);
/** The problem the Save As dialog shows. */
const [saveAsProblem, setSaveAsProblem] = createSignal<string | null>(null);

export { saveAsAsked, saveAsProblem };

/** Saves with `options` and hands the file to the person. Resolves with whether it was written; if not, the presentation is as unsaved as before. */
async function writeFile(
	{ openware, session }: SaveHost,
	options: Partial<SaveSettings>,
): Promise<boolean> {
	const before = saveRecord();
	try {
		const { name, bytes } = await session.save(options);
		const file = { name, data: bytes, type: "application/octet-stream" };
		if (await openware.files.save(file)) return true;
	} catch {
		if (problem() === null) setProblem(t("problem.cannot-save", { file: documentName() }));
	}
	takeBackSave(before);
	return false;
}

/** Opens the Save As dialog. Resolves once it closes, with whether it saved. */
export function requestSaveAs(): Promise<boolean> {
	setSaveAsProblem(null);
	return new Promise((resolve) => {
		setSaveAsAsked(() => resolve);
	});
}

/** Saves as File > Save does: under the presentation's name, or with the Save As dialog when it was never saved. Resolves with whether it saved. */
export function saveFile(host: SaveHost): Promise<boolean> {
	return hasFile() ? writeFile(host, {}) : requestSaveAs();
}

/** Closes the Save As dialog, telling whether it saved. */
export function closeSaveAs(saved: boolean): void {
	const reply = saveAsAsked();
	setSaveAsAsked(null);
	reply?.(saved);
}

/** Does what the Save As dialog's Save button does. The dialog shows a problem itself, and stays open while nothing is saved. */
export async function submitSaveAs(host: SaveHost, settings: SaveSettings): Promise<void> {
	if (await writeFile(host, settings)) {
		closeSaveAs(true);
		return;
	}
	setSaveAsProblem(problem());
	setProblem(null);
}

const save: Command = {
	run: savePresentation,
	disabled: () => documentPackage() === null,
	dialog: (typed) => ({ ...saveSettings(typed) }),
};

export const commands: Commands = { save };
