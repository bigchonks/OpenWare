import type { HeadlessSession, PressPlace, PressSpellingError } from "@openware/tool-sdk/headless";
import { batch, createSignal } from "solid-js";
import { anchorPlace } from "../../model/anchor-place.ts";
import { optionalText } from "../../model/arguments.ts";
import { sentenceAround } from "../../model/boundaries.ts";
import type { Arguments, Command, Commands } from "../../model/command.ts";
import { type CommandState, commandActions, runCommand } from "../../model/command-actions.ts";
import { lacksDictionary } from "../../model/dictionaries.ts";
import { applyEdit, currentDocument, isReadOnly, select, selection } from "../../model/document.ts";
import { cleanText } from "../../model/edit-inline.ts";
import { readInline } from "../../model/inline.ts";
import type { PlacedLine } from "../../model/layout.ts";
import { areaInLine } from "../../model/lines.ts";
import type { MenuAction } from "../../model/menu-action.ts";
import { placeArgument } from "../../model/places.ts";
import { isProtected } from "../../model/protection.ts";
import { replaceRanges } from "../../model/replace-ranges.ts";
import { cursorAt, cursorPlace, isEmpty, rangeOf } from "../../model/selection.ts";
import { setSidePane, sidePane } from "../../model/side-pane.ts";
import {
	errorAt,
	errorFrom,
	flaggedErrors,
	flaggedIn,
	ignoreEverywhere,
	ignoreHere,
	misspelling,
	type SpellingError,
	spellingErrors,
} from "../../model/spelling.ts";
import { openTextMenu } from "../../model/text-menu.ts";
import { lostLength } from "../../model/tracked-text.ts";
import { isReading } from "../../model/view.ts";
import { t } from "../../text.ts";

const CHECK = "review.spelling";
const NEXT = "review.next-misspelling";
const CHANGE = "review.change-spelling";
const CHANGE_ALL = "review.change-all-spelling";
const IGNORE = "review.ignore-spelling";
const IGNORE_ALL = "review.ignore-all-spelling";
const DELETE_REPEATED = "review.delete-repeated-word";

/** How often the user asked for the Spelling pane, which takes the focus each time. */
const [paneCalls, setPaneCalls] = createSignal(0);

export { lacksDictionary, paneCalls };

/** Whether the side panel shows the Spelling pane. */
export function isPaneOpen(): boolean {
	return sidePane() === "spelling";
}

export function closePane(): void {
	setSidePane(null);
}

/** Starts a session with no Spelling pane. */
export function startSpelling(): void {
	closePane();
}

/** The spelling errors flagged now, as the session's state gives them. */
export function misspellings() {
	return flaggedErrors().map(misspelling);
}

// Finding errors

/** Where the selection starts and ends: both the cursor's place while nothing is selected. */
function selectionEnds(): { start: PressPlace; end: PressPlace } {
	const selected = selection();
	if (selected.kind !== "text") {
		const place = cursorPlace(selected) ?? anchorPlace(currentDocument(), selected);
		return { start: place, end: place };
	}
	const { in: where, paragraph, start, to, end } = rangeOf(selected);
	return {
		start: { in: where, paragraph, offset: start },
		end: { in: where, paragraph: to, offset: end },
	};
}

/** The error at the cursor, or the one that is selected with no more than spaces after it. */
export function selectedError(): SpellingError | undefined {
	const selected = selection();
	if (selected.kind !== "text") return undefined;
	const { start, end } = selectionEnds();
	const error = errorAt(start);
	if (error === undefined || isEmpty(selected)) return error;
	const { text } = readInline(error.paragraph.element);
	const isWithin = start.paragraph === end.paragraph && start.offset < error.end;
	return isWithin && text.slice(error.end, end.offset).trim() === "" ? error : undefined;
}

function describe(error: SpellingError): PressSpellingError {
	return { ...misspelling(error), suggestions: error.suggestions() };
}

/** Selects an error and describes it, or tells with null that none is left. */
function selectError(error: SpellingError | undefined): PressSpellingError | null {
	if (error === undefined) return null;
	const { paragraph, start, end } = error;
	select({
		kind: "text",
		in: paragraph.story.where,
		anchor: { paragraph: paragraph.number, offset: start },
		head: { paragraph: paragraph.number, offset: end },
	});
	return describe(error);
}

const check: Command = {
	run: () =>
		batch(() => {
			setSidePane("spelling");
			return selectError(errorFrom(selectionEnds().start, true));
		}),
	// Read Mode has no side panel for the pane.
	disabled: () => isProtected() || isReading(),
};

const next: Command = {
	run: () => selectError(errorFrom(selectionEnds().end, false)),
	disabled: isProtected,
};

/** The error at the place that a command's arguments name, or without any at the cursor. */
function errorArgument(args: Arguments): SpellingError | undefined {
	const isCursor = [args.paragraph, args.offset, args.in].every((each) => each === undefined);
	if (isCursor) return selectedError();
	return errorAt(placeArgument(currentDocument(), args, cursorPlace(selection())));
}

const suggest: Command = {
	run(args) {
		const error = errorArgument(args);
		if (error === undefined) throw new Error(t("problem.no-spelling-error"));
		return describe(error);
	},
};

// Changing and ignoring them

/** Goes on to the next error while the Spelling pane is open. */
function goOn(): void {
	if (isPaneOpen()) selectError(errorFrom(selectionEnds().end, false));
}

/** The text that takes the place of an error: what the command is given, on one line, or else the first suggestion. */
function replacementFor(error: SpellingError, args: Arguments): string {
	const to = optionalText(args, "to") ?? error.suggestions()[0];
	if (to === undefined) throw new Error(t("problem.no-suggestion", { word: error.word }));
	const text = cleanText(to).replace(/\s+/g, " ").trim();
	if (text === "") throw new Error(t("problem.empty-replacement"));
	return text;
}

/** Where the cursor stands once errors have given way to a text of `length` characters: after the one that was selected. */
function cursorAfter(
	{ paragraph, start, end }: SpellingError,
	replaced: readonly SpellingError[],
	length: number,
) {
	const upTo = replaced.filter(
		(each) => each.paragraph.element === paragraph.element && each.start <= start,
	);
	const offset = upTo.reduce((moved, each) => {
		const stretch = { from: each.start, to: each.end };
		return moved + length - lostLength(paragraph.element, stretch);
	}, end);
	return cursorAt({ in: paragraph.story.where, paragraph: paragraph.number, offset });
}

/** Puts a text in place of errors, the one at the cursor among them, as one change. */
function replaceErrors(
	error: SpellingError,
	replaced: readonly SpellingError[],
	{ text, name, repeat }: { text: string; name: string; repeat: () => void },
): void {
	const replacements = replaced.map(({ paragraph, start, end }) => {
		const { number, story } = paragraph;
		return { range: { in: story.where, paragraph: number, start, to: number, end }, text };
	});
	batch(() => {
		applyEdit({
			name,
			pack: replaceRanges(currentDocument(), replacements),
			selection: cursorAfter(error, replaced, text.length),
			repeat,
		});
		goOn();
	});
}

function changeError(args: Arguments): void {
	const error = selectedError();
	if (error === undefined) return;
	const text = replacementFor(error, args);
	const repeat = () => changeError({ to: text });
	replaceErrors(error, [error], { text, name: t("spelling.change"), repeat });
}

function changeEverywhere(args: Arguments): number {
	const error = selectedError();
	if (error === undefined) return 0;
	const text = replacementFor(error, args);
	const alike = spellingErrors().filter(
		({ kind, word }) => kind === error.kind && word === error.word,
	);
	const repeat = () => void changeEverywhere({ to: text });
	replaceErrors(error, alike, { text, name: t("spelling.change-all"), repeat });
	return alike.length;
}

function deleteRepeated(): void {
	const error = selectedError();
	if (error?.kind !== "repeated") return;
	const before = readInline(error.paragraph.element).text.slice(0, error.start);
	const start = before.replace(/[ \u00A0]+$/, "").length;
	const widened = { ...error, start };
	replaceErrors(widened, [widened], {
		text: "",
		name: t("spelling.delete-repeated"),
		repeat: deleteRepeated,
	});
}

/** Ignores the error at the cursor in one of two ways, and goes on. */
function ignoreError(ignore: (error: SpellingError) => void): void {
	const error = selectedError();
	if (error === undefined) return;
	batch(() => {
		ignore(error);
		goOn();
	});
}

const hasNoError = () => selectedError() === undefined;
const cannotChange = () => isReadOnly() || hasNoError();

export const commands: Commands = {
	[CHECK]: check,
	[NEXT]: next,
	"review.spelling-suggestions": suggest,
	[CHANGE]: { run: changeError, disabled: cannotChange },
	[CHANGE_ALL]: { run: changeEverywhere, disabled: cannotChange },
	[IGNORE]: { run: () => ignoreError(ignoreHere), disabled: hasNoError },
	[IGNORE_ALL]: { run: () => ignoreError(ignoreEverywhere), disabled: hasNoError },
	[DELETE_REPEATED]: {
		run: deleteRepeated,
		disabled: () => isReadOnly() || selectedError()?.kind !== "repeated",
	},
};

// What the interface shows

/** Whether the document has an error left. */
export function hasErrors(): boolean {
	return spellingErrors().length > 0;
}

/** The sentence that an error is in, parted around its word. */
export function sentenceOf({ paragraph, start, end }: SpellingError) {
	const { text } = readInline(paragraph.element);
	const [from, to] = sentenceAround(text, start);
	return {
		before: text.slice(from, start),
		word: text.slice(start, end),
		after: text.slice(end, Math.max(end, to)),
	};
}

/** The parts of a line that errors are on, in points from the left edge of the line's column. */
export function errorAreas({ box: { block, line } }: PlacedLine) {
	return flaggedIn(block).flatMap((error) => {
		const area = areaInLine(line, error);
		if (area === undefined) return [];
		const { kind, word } = error;
		const name =
			kind === "misspelt" ? t("spelling.misspelt", { word }) : t("spelling.repeated", { word });
		return [{ ...area, name }];
	});
}

/** The actions on the error at the cursor, which the Spelling pane and the menu of the text run. */
export function errorActions(session: HeadlessSession, state: CommandState) {
	const { plain } = commandActions(session, state);
	const changeTo = (command: string, label: string, to: string): MenuAction => ({
		...plain(command, label),
		run: () => void runCommand(session, command, { to }),
	});
	return {
		change: (to: string, label = t("spelling.change")) => changeTo(CHANGE, label, to),
		changeAll: (to: string) => changeTo(CHANGE_ALL, t("spelling.change-all"), to),
		ignore: plain(IGNORE, t("spelling.ignore")),
		ignoreAll: plain(IGNORE_ALL, t("spelling.ignore-all")),
		deleteRepeated: plain(DELETE_REPEATED, t("spelling.delete-repeated")),
	};
}

/** The items that the menu of the text holds first on an error, under Proofing. */
function proofingItems(
	session: HeadlessSession,
	state: CommandState,
	more: MenuAction,
): MenuAction[] {
	const error = selectedError();
	if (error === undefined) return [];
	const actions = errorActions(session, state);
	if (error.kind === "repeated") return [actions.deleteRepeated, actions.ignore, more];
	const suggestions = error.suggestions().map((word) => actions.change(word, word));
	const none: MenuAction = { label: t("spelling.no-suggestions"), disabled: true };
	const offered = suggestions.length === 0 ? [none] : suggestions;
	return [...offered, actions.ignore, actions.ignoreAll, more];
}

/** The Spelling item of the Review menu, its keys, the status bar's button, and what the menu of the text holds first. */
export function spellingActions(
	session: HeadlessSession,
	state: CommandState & { readonly misspellings: readonly unknown[] },
) {
	const { plain } = commandActions(session, state);
	const openPane = async () => {
		await runCommand(session, CHECK);
		setPaneCalls((before) => before + 1);
	};
	const openNext = async () => {
		await runCommand(session, NEXT);
		if (selectedError() !== undefined) openTextMenu();
	};
	const checkAll: MenuAction = {
		...plain(CHECK, t("spelling.check"), "F7"),
		run: () => void openPane(),
	};
	const nextError: MenuAction = {
		...plain(NEXT, t("spelling.next"), "Alt+F7"),
		run: () => void openNext(),
	};
	const menu: MenuAction = { label: t("spelling.title"), submenu: [checkAll, nextError] };
	const button: MenuAction = {
		...checkAll,
		label: lacksDictionary()
			? t("spelling.unavailable")
			: t("spelling.count", { count: state.misspellings.length }),
	};
	const context = (): MenuAction[] => {
		const more = { ...checkAll, label: t("spelling.see-more"), shortcuts: [] };
		const group = proofingItems(session, state, more);
		return group.length === 0 ? [] : [{ label: t("spelling.proofing"), group }];
	};
	return { menu, button, context, keys: { checkAll, nextError } };
}
