/** Spaces and opening marks, such as a quotation mark, then the character after them with its accents. */
const FIRST = /^[ \u00A0\p{Pi}\p{Ps}"'¿¡]*[^\s\uFFFC]\p{M}*/u;

/** The start of a text that a drop cap takes: its first letter with the opening marks before it, or "" where it starts with a tab, a break or an object. */
export function firstLetters(text: string): string {
	return FIRST.exec(text)?.[0] ?? "";
}
