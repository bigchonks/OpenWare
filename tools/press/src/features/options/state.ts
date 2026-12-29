import type { HeadlessSession, PressOptions } from "@openware/tool-sdk/headless";
import { batch, createSignal } from "solid-js";
import { optionalFlag } from "../../model/arguments.ts";
import type { Arguments, Commands } from "../../model/command.ts";
import { acceptDialog, runCommand } from "../../model/command-actions.ts";
import { isSpellingHidden, setIsSpellingHidden } from "../../model/hidden-spelling.ts";
import { keepOptions } from "../../model/kept-options.ts";
import type { MenuAction } from "../../model/menu-action.ts";
import { givenOptions } from "../../model/option-arguments.ts";
import { filledOptions, option, ownOptions } from "../../model/options.ts";
import { isReading } from "../../model/view.ts";
import { t } from "../../text.ts";

const OPTIONS = "file.options";

/** Whether the spelling errors of the open document are hidden once arguments are taken. */
function hidesErrors(args: Arguments): boolean {
	return optionalFlag(args, "hideSpellingErrors") ?? isSpellingHidden();
}

/** The options as they are in use, with those that are typed in place of theirs. */
export function shownOptions(typed: Arguments = {}): PressOptions {
	const options = filledOptions({ ...ownOptions(), ...givenOptions(typed) });
	return { ...options, hideSpellingErrors: hidesErrors(typed) };
}

async function setOptions(args: Arguments): Promise<void> {
	const given = givenOptions(args);
	const isHidden = hidesErrors(args);
	await batch(() => {
		setIsSpellingHidden(isHidden);
		return keepOptions(given);
	});
}

export const commands: Commands = {
	[OPTIONS]: {
		run: setOptions,
		dialog: (typed) => ({ ...shownOptions(typed) }),
		disabled: isReading,
	},
};

// The interface

const [isSettingOptions, setIsSettingOptions] = createSignal(false);

/** Whether the Options dialog is open. */
export { isSettingOptions };

export function closeOptions(): void {
	setIsSettingOptions(false);
}

/** Sets the options changed in the dialog, and closes that unless there is a problem with them. */
export function acceptOptions(session: HeadlessSession, typed: Arguments): Promise<void> {
	return acceptDialog(session, OPTIONS, typed, closeOptions);
}

/** The last item of the File menu. */
export function optionsAction(): MenuAction {
	return { label: t("options.open"), run: () => setIsSettingOptions(true) };
}

/** What the Insert key does while it controls overtype mode, unless it pastes. */
export function overtypeKeys(session: HeadlessSession): Readonly<Record<string, MenuAction>> {
	if (!option("insertKeyOvertype") || option("insertKeyPaste")) return {};
	const run = () => void runCommand(session, OPTIONS, { overtype: !option("overtype") });
	return { overtype: { label: t("options.overtype"), shortcuts: ["Insert"], run } };
}
