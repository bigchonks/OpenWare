/** A typed description as a file can hold it: with its lines, but without other control characters. */
export function describingText(typed: string): string {
	return typed.replace(/\r\n?/g, "\n").replace(/(?![\n\t])\p{Cc}|\p{Cs}|[\uFFFE\uFFFF]/gu, "");
}
