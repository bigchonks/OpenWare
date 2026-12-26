import type { HeadlessSession } from "@openware/tool-sdk/headless";
import { createSignal } from "solid-js";
import { choice, flag, numberWithin } from "../../model/arguments.ts";
import { changeProperties, type ParagraphChange } from "../../model/change-paragraphs.ts";
import type { Arguments, Commands } from "../../model/command.ts";
import { type CommandState, commandActions } from "../../model/command-actions.ts";
import { currentDocument } from "../../model/document.ts";
import { itemsAt } from "../../model/format-lists.ts";
import { applyParagraphs, hasNoParagraph } from "../../model/format-paragraphs.ts";
import { listProperty, withListIndent } from "../../model/indents.ts";
import {
	type LevelIndents,
	levelIndents,
	NO_STOP,
	SUFFIXES,
	withLevelIndents,
} from "../../model/level-indents.ts";
import {
	cursorItem,
	itemsOf,
	type ListItem,
	listBefore,
	numberOf,
} from "../../model/list-items.ts";
import type { MenuAction } from "../../model/menu-action.ts";
import { addStartedList, replaceLevel } from "../../model/new-list.ts";
import { numberText } from "../../model/number-text.ts";
import { bulletLabel } from "../../model/numbering.ts";
import { NUMBER, numberFormatText } from "../../model/numbers.ts";
import type { OfficePackage } from "../../model/package.ts";
import { withProperty } from "../../model/properties.ts";
import { t } from "../../text.ts";

const RESTART = "list.restart";
const CONTINUE = "list.continue";
const SET_VALUE = "list.set-value";
const ADJUST = "list.adjust-indents";

/** The largest number that an item can be set to. */
export const MOST_VALUE = 32_767;

/** The furthest from the margin that labels and text go, in points. */
const FURTHEST = 1584;
export const POSITION_RANGE = [-FURTHEST, FURTHEST] as const;
export const INDENT_RANGE = [0, FURTHEST] as const;

const NEW_LIST = "Start new list";
export const PREVIOUS_LIST = "Continue from previous list";

/** The ways to number an item in the order the dialog shows them. */
export const WAYS = [NEW_LIST, PREVIOUS_LIST] as const;

/** What Set Numbering Value sets. */
export interface ValueSettings {
	readonly how: (typeof WAYS)[number];
	/** Whether a list that goes on from the one before counts from `value`. */
	readonly advance: boolean;
	readonly value: number;
}

/** A change of a list as Undo names and repeats it. */
interface ListCommand {
	readonly name: string;
	repeat(): void;
}

// The cursor's item

/** The item with a number that the cursor is in, or undefined where there is none to change. */
function numberedItem(): ListItem | undefined {
	const item = hasNoParagraph() ? undefined : cursorItem();
	return item !== undefined && bulletLabel(item.level) === undefined ? item : undefined;
}

function isOutsideNumbers(): boolean {
	return numberedItem() === undefined;
}

function isOutsideLists(): boolean {
	return hasNoParagraph() || cursorItem() === undefined;
}

/** Whether the list of the cursor's item has none before it to go on from. */
function hasNoListBefore(): boolean {
	const item = numberedItem();
	return item === undefined || listBefore(currentDocument(), item) === undefined;
}

// Numbers

/** Puts items in another list at the levels they are on, as one step. `pack` holds that list. */
function moveItems(
	{ name, repeat }: ListCommand,
	pack: OfficePackage,
	items: readonly ListItem[],
	list: string,
): void {
	const changes = items.map(({ block, place }): [ListItem["block"], ParagraphChange] => {
		const property = listProperty(list, place.level);
		return [
			block,
			(paragraph) => changeProperties(paragraph, (own) => withProperty(own, property)),
		];
	});
	applyParagraphs(name, pack, new Map(changes), repeat);
}

/** Numbers an item `start`, and has those after it in its list count on from there. The new list looks as `like` does. */
function startAt(command: ListCommand, item: ListItem, start: number, like: string): void {
	const document = currentDocument();
	const items = itemsOf(document, item.place.list);
	const following = items.slice(items.findIndex(({ block }) => block === item.block));
	const place = { list: like, level: item.place.level };
	const added = addStartedList(document.pack, document.main, place, start);
	moveItems(command, added.pack, following, added.list);
}

function restartList(): void {
	const item = numberedItem();
	if (item === undefined) return;
	const command = { name: t("list-values.restart"), repeat: restartList };
	startAt(command, item, 1, item.place.list);
}

/** Puts the items of an item's list in the last one before it with the same format. */
function joinListBefore(command: ListCommand, item: ListItem): void {
	const document = currentDocument();
	const before = listBefore(document, item);
	if (before === undefined) return;
	moveItems(command, document.pack, itemsOf(document, item.place.list), before);
}

function continueList(): void {
	const item = numberedItem();
	if (item === undefined) return;
	joinListBefore({ name: t("list-values.continue"), repeat: continueList }, item);
}

/** Whether an item is the first of its list. */
function isFirst({ block, place }: ListItem): boolean {
	return itemsOf(currentDocument(), place.list)[0]?.block === block;
}

/** The list that an item goes on from: its own past its start, or else the one before it. Throws when there is none. */
function continuedList(item: ListItem): string {
	const list = isFirst(item) ? listBefore(currentDocument(), item) : item.place.list;
	if (list === undefined) throw new Error(t("problem.no-previous-list"));
	return list;
}

function setValue(settings: ValueSettings): void {
	const item = numberedItem();
	if (item === undefined) return;
	const command = { name: t("list-values.set-value"), repeat: () => setValue(settings) };
	if (settings.how === NEW_LIST) {
		startAt(command, item, settings.value, item.place.list);
		return;
	}
	const continued = continuedList(item);
	if (settings.advance) startAt(command, item, settings.value, continued);
	else joinListBefore(command, item);
}

/** The number that an item is set to: the one it has where the arguments give none. */
function valueArgument({ value }: Arguments): number {
	const field = t("list-values.value");
	const message = t("problem.field-between", { field, least: 0, most: MOST_VALUE });
	const given = numberWithin(value, [0, MOST_VALUE], message);
	if (given === undefined) return cursorNumber();
	if (!Number.isInteger(given)) throw new Error(message);
	return given;
}

/** The number of the cursor's item, or 1 where that has none. */
function cursorNumber(): number {
	const item = numberedItem();
	return item === undefined ? 1 : numberOf(currentDocument(), item);
}

function valueSettings(args: Arguments): ValueSettings {
	const how = choice(args, "how", { choices: WAYS, usual: NEW_LIST });
	const advance = flag(args, "advance") && how === PREVIOUS_LIST;
	return { how, advance, value: valueArgument(args) };
}

/** What Set Numbering Value opens with. */
export function openedValue(): ValueSettings {
	return valueSettings({});
}

/** What the cursor's item and the two after it read once it has the number `value`; nothing for one it cannot have. */
export function previewNumbers(value: number): string[] {
	const level = numberedItem()?.level;
	const isValue = Number.isInteger(value) && value >= 0 && value <= MOST_VALUE;
	if (level === undefined || !isValue) return [];
	const format = numberFormatText(level) ?? NUMBER;
	return [value, value + 1, value + 2].map((each) =>
		format.replace(NUMBER, () => numberText(each, level.format)),
	);
}

// Indents

/** Whether the cursor's item has a bullet, whose place the dialog names after it. */
function hasBullet(): boolean {
	const item = cursorItem();
	return item !== undefined && bulletLabel(item.level) !== undefined;
}

/** What the place of the labels is called at the cursor. */
export function positionName(): string {
	return hasBullet() ? t("list-values.bullet-position") : t("list-values.number-position");
}

/** What Adjust List Indents opens with: the level of the cursor's item, or that of a new list outside lists. */
export function openedIndents(): LevelIndents {
	const item = cursorItem();
	if (item !== undefined) return levelIndents(item.level);
	return {
		numberPosition: 18,
		textIndent: 36,
		followNumberWith: "Tab character",
		tabStop: NO_STOP,
	};
}

/** A place in points that a field of the dialog holds, or undefined where it is left out. */
function pointsIn(
	value: unknown,
	field: string,
	range: readonly [number, number],
): number | undefined {
	const [least, most] = range;
	return numberWithin(value, range, t("problem.field-points", { field, least, most }));
}

function stopArgument({ tabStop }: Arguments): LevelIndents["tabStop"] | undefined {
	if (tabStop === NO_STOP) return tabStop;
	return pointsIn(tabStop, t("list-values.tab-stop"), POSITION_RANGE);
}

/** The indents that arguments give, those of the cursor's level where they leave one out. */
function indentSettings(args: Arguments): LevelIndents {
	const opened = openedIndents();
	const { numberPosition, textIndent } = args;
	const usual = opened.followNumberWith;
	return {
		numberPosition:
			pointsIn(numberPosition, positionName(), POSITION_RANGE) ?? opened.numberPosition,
		textIndent:
			pointsIn(textIndent, t("list-values.text-indent"), INDENT_RANGE) ?? opened.textIndent,
		followNumberWith: choice(args, "followNumberWith", { choices: SUFFIXES, usual }),
		tabStop: stopArgument(args) ?? opened.tabStop,
	};
}

/** Moves the labels and the text of the level that the cursor's item is on, for every item of the list there. */
function adjustIndents(settings: LevelIndents): void {
	const item = cursorItem();
	if (item === undefined) return;
	const document = currentDocument();
	const { place, level } = item;
	const changed = withLevelIndents(level.element, settings);
	const pack = replaceLevel(document.pack, document.main, place, changed);
	// Named by the paragraph itself, the list's indents take the place of those of its style.
	const property = listProperty(place.list, place.level);
	const follow: ParagraphChange = (paragraph) =>
		changeProperties(paragraph, (own) => withProperty(withListIndent(own), property));
	const changes = itemsAt(document, place).map((block) => [block, follow] as const);
	const repeat = () => adjustIndents(settings);
	applyParagraphs(t("list-values.adjust-indents"), pack, new Map(changes), repeat);
}

// The commands

export const commands: Commands = {
	[RESTART]: { run: restartList, disabled: isOutsideNumbers },
	[CONTINUE]: { run: continueList, disabled: hasNoListBefore },
	[SET_VALUE]: {
		run: (args) => setValue(valueSettings(args)),
		disabled: isOutsideNumbers,
		dialog: (typed) => ({ ...valueSettings(typed) }),
	},
	[ADJUST]: {
		run: (args) => adjustIndents(indentSettings(args)),
		disabled: isOutsideLists,
		dialog: (typed) => ({ ...indentSettings(typed) }),
	},
};

// The interface

/** The dialog of a list that is open, or null for none. */
const [listDialog, setListDialog] = createSignal<"value" | "indents" | null>(null);

export { listDialog };

export function closeListDialog(): void {
	setListDialog(null);
}

/** Runs a dialog's command and closes it. On a problem it stays open and shows that. */
async function accept(session: HeadlessSession, command: string, settings: object): Promise<void> {
	try {
		await session.run(command, { ...settings });
		closeListDialog();
	} catch {
		// The dialog shows the problem that the session's state now holds.
	}
}

export function acceptValue(session: HeadlessSession, settings: ValueSettings): Promise<void> {
	return accept(session, SET_VALUE, settings);
}

export function acceptIndents(session: HeadlessSession, settings: LevelIndents): Promise<void> {
	return accept(session, ADJUST, settings);
}

/** The items for lists of the Numbering menu, and of a right-click on a list item, as the session's state has them now. */
export function listValueActions(session: HeadlessSession, state: CommandState) {
	const { plain } = commandActions(session, state);
	const opening = (
		command: string,
		label: string,
		dialog: NonNullable<ReturnType<typeof listDialog>>,
	): MenuAction => ({
		label,
		disabled: state.disabled.includes(command),
		run: () => setListDialog(dialog),
	});
	const menu: readonly MenuAction[] = [
		plain(RESTART, t("list-values.restart")),
		plain(CONTINUE, t("list-values.continue")),
		opening(SET_VALUE, t("list-values.set-value"), "value"),
		opening(ADJUST, t("list-values.adjust-indents"), "indents"),
	];
	return { menu, context: state.disabled.includes(ADJUST) ? [] : menu };
}
