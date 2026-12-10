import { baseName } from "./base-name.ts";

/** The name of the file holding page `position` of the document `name`, such as alpha-1.pdf
 * for page 1 of alpha.pdf. */
export function pageFileName(name: string, position: number): string {
	return `${baseName(name)}-${position}.pdf`;
}
