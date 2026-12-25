import { t } from "../text.ts";

const EXTENSION = /\.(docx|dotx|txt|md)$/i;

/** The characters that a file's name cannot hold. */
const NOT_IN_NAMES = /[\\/:*?"<>|]/g;

/** The name of a document's file without its extension. */
export function withoutExtension(name: string): string {
	return name.replace(EXTENSION, "");
}

/** A text without the characters that a file's name cannot hold. */
export function allowedInName(text: string): string {
	return text.replace(NOT_IN_NAMES, "");
}

/** Throws when a file cannot have a name, given without its extension. */
export function checkFileName(name: string): void {
	if (name.trim() === "") throw new Error(t("problem.empty-name"));
	if (name.search(NOT_IN_NAMES) >= 0) throw new Error(t("problem.illegal-name"));
}
