import type { HeadlessSession, PressRange } from "@openware/tool-sdk/headless";
import { characterOfCode, unicodeOf } from "../../model/character-codes.ts";
import type { Command, Commands } from "../../model/command.ts";
import { type CommandState, commandActions } from "../../model/command-actions.ts";
import {
	applyEdit,
	currentDocument,
	isReadOnly,
	selection,
	typingFormat,
} from "../../model/document.ts";
import { replaceRange } from "../../model/edit-text.ts";
import { readInline } from "../../model/inline.ts";
import type { MenuAction } from "../../model/menu-action.ts";
import type { OpenDocument } from "../../model/open-document.ts";
import { paragraphAt } from "../../model/places.ts";
import { isEmpty, rangeOf, type TextSelection } from "../../model/selection.ts";
import { t } from "../../text.ts";
import { type Codes, toggledAtEnd } from "./logic/toggled-at-end.ts";

const CODES: Codes = {
	characterOf: (digits) => characterOfCode(digits, "Unicode (hex)"),
	codeOf: unicodeOf,
};

const TOGGLE = "text.toggle-character-code";

/** What Alt+X changes: the code or the character before the cursor, or at the end of the selected text. */
function toggledIn(
	document: OpenDocument,
	selected: TextSelection,
): { range: PressRange; text: string } | undefined {
	const range = rangeOf(selected);
	if (range.paragraph !== range.to) return undefined;
	const { text } = readInline(
		paragraphAt(document, { in: range.in, paragraph: range.paragraph, offset: range.end }).element,
	);
	const from = isEmpty(selected) ? 0 : range.start;
	const toggled = toggledAtEnd(text.slice(from, range.end), CODES);
	if (toggled === undefined) return undefined;
	const { start, end } = toggled;
	return { range: { ...range, start: from + start, end: from + end }, text: toggled.text };
}

function toggleCode(): void {
	const document = currentDocument();
	const selected = selection();
	const toggled = selected.kind === "text" ? toggledIn(document, selected) : undefined;
	if (toggled === undefined) return;
	applyEdit({
		...replaceRange(document, toggled.range, toggled.text, typingFormat()),
		name: t("special-typing.toggle"),
		repeat: toggleCode,
	});
}

const toggle: Command = {
	run: toggleCode,
	disabled: () => isReadOnly() || selection().kind !== "text",
};

export const commands: Commands = { [TOGGLE]: toggle };

/** The key that turns a code into its character and back. */
export function characterCodeKeys(
	session: HeadlessSession,
	state: CommandState,
): Readonly<Record<string, MenuAction>> {
	const { plain } = commandActions(session, state);
	return { characterCode: plain(TOGGLE, t("special-typing.toggle"), "Alt+X") };
}
