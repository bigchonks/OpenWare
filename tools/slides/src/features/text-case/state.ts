import { givenChoice } from "../../model/arguments.ts";
import { changeActedText, changesActedText } from "../../model/change-characters.ts";
import type { Command, Commands } from "../../model/command.ts";
import { formatText, hasFormattedText } from "../../model/format-text.ts";
import { withoutFormatting } from "../../model/run-properties.ts";
import { changeLetters, type LetterCase } from "./logic/change-letters.ts";

/** The cases that Change Case offers, in its order. */
export const LETTER_CASES: readonly LetterCase[] = [
	"sentence",
	"lower",
	"upper",
	"capitalise",
	"toggle",
];

/** A command on text, and so disabled while there is none to act on. */
function onText(run: Command["run"]): Command {
	return { run, disabled: () => !hasFormattedText() };
}

function changeCase(letterCase: LetterCase): void {
	changeActedText((characters) => changeLetters(characters, letterCase));
}

/** Whether the text is all in a case already. */
function isIn(letterCase: LetterCase): boolean {
	return !changesActedText((characters) => changeLetters(characters, letterCase));
}

/** The case after the one the text is in. Lowercase is asked first, as text without a sentence's start is in both. */
function nextCase(): LetterCase {
	if (isIn("lower")) return "upper";
	return isIn("sentence") ? "lower" : "sentence";
}

export const commands: Commands = {
	"text.change-case": onText((args) => changeCase(givenChoice(args, "case", LETTER_CASES))),
	"text.cycle-case": onText(() => changeCase(nextCase())),
	"text.clear-formatting": onText(() => formatText(withoutFormatting)),
};
