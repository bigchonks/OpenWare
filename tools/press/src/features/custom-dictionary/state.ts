import type { HeadlessSession } from "@openware/tool-sdk/headless";
import { batch, createSignal } from "solid-js";
import { optionalFlag, optionalText } from "../../model/arguments.ts";
import { runAsking } from "../../model/asked-question.ts";
import { type Arguments, type Commands, Question } from "../../model/command.ts";
import { acceptDialog, type CommandState, commandActions } from "../../model/command-actions.ts";
import { changeCustomWords, customWords } from "../../model/custom-dictionary.ts";
import { isSpellingHidden, setIsSpellingHidden } from "../../model/hidden-spelling.ts";
import type { MenuAction } from "../../model/menu-action.ts";
import { goOnChecking, selectedError } from "../../model/selected-error.ts";
import { forgetIgnored } from "../../model/spelling.ts";
import { isReading } from "../../model/view.ts";
import { t } from "../../text.ts";

const ADD_SELECTED = "review.add-to-dictionary";
const CHANGE_WORDS = "review.custom-dictionary";
const HIDE = "review.hide-spelling";
const RECHECK = "review.recheck-spelling";

/** The misspelt word at the cursor or selected, or undefined where there is none. */
function selectedMisspelling() {
	const error = selectedError();
	return error?.kind === "misspelt" ? error : undefined;
}

/** Adds the misspelt word at the cursor, and goes on to the next error where the Spelling pane is open. */
async function addSelected(): Promise<void> {
	const error = selectedMisspelling();
	if (error === undefined) return;
	await batch(() => {
		const kept = changeCustomWords({ add: error.checked.word });
		goOnChecking();
		return kept;
	});
}

/** Adds a word, deletes one, or does both, and tells the words that there are then. */
async function changeWords(args: Arguments): Promise<string[]> {
	await changeCustomWords({
		add: optionalText(args, "add"),
		delete: optionalText(args, "delete"),
	});
	return customWords();
}

function hideErrors(args: Arguments): void {
	setIsSpellingHidden(optionalFlag(args, "on") ?? !isSpellingHidden());
}

/** Flags again what the user chose to ignore, once the answer is yes. */
function recheck(args: Arguments): void {
	const isConfirmed = optionalFlag(args, "confirm");
	if (isConfirmed === undefined) throw new Question(t("custom-dictionary.recheck-question"));
	if (isConfirmed) forgetIgnored();
}

export const commands: Commands = {
	[ADD_SELECTED]: { run: addSelected, disabled: () => selectedMisspelling() === undefined },
	[CHANGE_WORDS]: { run: changeWords, disabled: isReading },
	[HIDE]: {
		run: hideErrors,
		disabled: isReading,
		pressed: () => (isSpellingHidden() ? t("custom-dictionary.hide") : undefined),
	},
	[RECHECK]: { run: recheck, disabled: isReading },
};

// The interface

const [isEditingWords, setIsEditingWords] = createSignal(false);

/** Whether the Custom Dictionary dialog is open. */
export { isEditingWords };

export function closeWords(): void {
	setIsEditingWords(false);
}

/** Adds a word or deletes one. The dialog stays open, and `onChanged` runs once that is done. */
export function editWords(
	session: HeadlessSession,
	change: { readonly add: string } | { readonly delete: string },
	onChanged: () => void,
): Promise<void> {
	return acceptDialog(session, CHANGE_WORDS, { ...change }, onChanged);
}

/** The items for the user's dictionary and the document's errors in Review > Spelling, one of which the status bar's Spelling button offers too. */
export function customDictionaryActions(session: HeadlessSession, state: CommandState) {
	const { plain, toggle } = commandActions(session, state);
	const words: MenuAction = {
		label: t("custom-dictionary.title"),
		run: () => setIsEditingWords(true),
	};
	const hide = toggle(HIDE, t("custom-dictionary.hide"));
	const title = t("custom-dictionary.recheck");
	const again: MenuAction = {
		...plain(RECHECK, title),
		run: () => void runAsking(session, RECHECK, { title, confirmed: { confirm: true } }),
	};
	return { menu: [words, hide, again], hide };
}
