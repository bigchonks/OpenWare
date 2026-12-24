import { t } from "../text.ts";
import { applyEdit, selection } from "./document.ts";
import type { Change } from "./edit-text.ts";
import type { TextSelection } from "./selection.ts";

/** How long after a letter the next one still belongs to the same change, in milliseconds. */
const TYPING_PAUSE = 1000;

/** Where and when the last letter was typed, and all that was typed in its change. */
let lastLetter:
	| { readonly at: TextSelection; readonly time: number; readonly typed: string }
	| undefined;

function isLetter(text: string): boolean {
	return /^[^\n]$/u.test(text);
}

/** What the change that a letter goes on with has typed so far, or undefined for one that starts its own. */
function typedBefore(text: string): string | undefined {
	if (lastLetter === undefined || lastLetter.at !== selection() || !isLetter(text)) {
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
	applyEdit({
		...change,
		name: t("change.typing"),
		joins: before !== undefined,
		repeat: () => {
			lastLetter = undefined;
			typeAgain(typed);
		},
	});
	const after = selection();
	const goesOn = after.kind === "text" && isLetter(text);
	lastLetter = goesOn ? { at: after, time: Date.now(), typed } : undefined;
}
