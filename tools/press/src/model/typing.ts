import { t } from "../text.ts";
import { applyEdit, type Edit, isJustAfter, selection } from "./document.ts";
import type { Change } from "./edit-text.ts";

/** How long after a letter the next one still belongs to the same change, in milliseconds. */
const TYPING_PAUSE = 1000;

/** The change that typed the last letter, when that was, and all that was typed with it. */
let lastLetter: { readonly edit: Edit; readonly time: number; readonly typed: string } | undefined;

function isLetter(text: string): boolean {
	return /^[^\n]$/u.test(text);
}

/** What the change that a letter goes on with has typed so far, or undefined for one that starts its own. */
function typedBefore(text: string): string | undefined {
	if (lastLetter === undefined || !isJustAfter(lastLetter.edit) || !isLetter(text)) {
		return undefined;
	}
	return Date.now() - lastLetter.time < TYPING_PAUSE ? lastLetter.typed : undefined;
}

/** Makes the change that types `text`, one with the letters typed just before it. `typeAgain` types all of them where the cursor is then. */
export function applyTyping(
	change: Change,
	text: string,
	typeAgain: (typed: string) => void,
): void {
	const before = typedBefore(text);
	const typed = `${before ?? ""}${text}`;
	const edit: Edit = {
		...change,
		name: t("change.typing"),
		joins: before !== undefined,
		repeat: () => {
			lastLetter = undefined;
			typeAgain(typed);
		},
	};
	applyEdit(edit);
	const goesOn = selection().kind === "text" && isLetter(text);
	lastLetter = goesOn ? { edit, time: Date.now(), typed } : undefined;
}
