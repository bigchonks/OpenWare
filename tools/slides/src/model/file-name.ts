import { t } from "../text.ts";
import { documentName } from "./document.ts";

/** The extensions of the files that hold a presentation. */
const PRESENTATION = /\.(pptx|potx|ppsx)$/i;

/** Characters that no file name may hold on every system. */
const NOT_IN_NAMES = /[\\/:*?"<>|\p{Cc}]/u;

/** The most characters a name may have before its extension: Openware saves names of at most 255. */
const MOST_CHARACTERS = 250;

/** Whether a file can have `name`, of at most `most` characters, on every system. */
export function isFileName(name: string, most: number): boolean {
	return name.trim() !== "" && name.length <= most && !NOT_IN_NAMES.test(name);
}

/** The presentation's name without its extension. */
export function baseName(): string {
	return documentName().replace(PRESENTATION, "");
}

/** The name of a file of a type, such as pdf, that a person called `base`, with the extension or without it. Throws when no file can have it. */
export function fileNameOf(base: string, extension: string): string {
	const typed = base.replace(PRESENTATION, "");
	const isWritten = typed.toLowerCase().endsWith(`.${extension}`);
	const name = (isWritten ? typed.slice(0, -extension.length - 1) : typed).trim();
	if (!isFileName(name, MOST_CHARACTERS)) {
		throw new Error(t("problem.file-name", { most: MOST_CHARACTERS }));
	}
	return `${name}.${extension}`;
}
