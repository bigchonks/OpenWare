import type { CharacterRange } from "./characters-in.ts";

/** Whether two ranges select the same characters the same way. */
export function isSameRange(
	one: CharacterRange | undefined,
	other: CharacterRange | null,
): boolean {
	const isSameWay = (one?.isBackward ?? false) === (other?.isBackward ?? false);
	return one?.start === other?.start && one?.end === other?.end && isSameWay;
}
