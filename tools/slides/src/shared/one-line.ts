/** A typed name on one line, without the spaces around it. */
export function oneLine(typed: string): string {
	return typed.replace(/\p{Cc}+/gu, " ").trim();
}
