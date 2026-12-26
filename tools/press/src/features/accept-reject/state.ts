import type { HeadlessSession, PressPlace, PressRange } from "@openware/tool-sdk/headless";
import { batch } from "solid-js";
import { flag, wholeNumber } from "../../model/arguments.ts";
import { withHeaderAt } from "../../model/blank-headers.ts";
import { type TrackedChange, trackedChanges } from "../../model/changes.ts";
import type { Arguments, Command, Commands } from "../../model/command.ts";
import { type CommandState, commandActions, runCommand } from "../../model/command-actions.ts";
import { hasSeveralRanges } from "../../model/delete-ranges.ts";
import {
	applyEdit,
	currentDocument,
	isReadOnly,
	select,
	selection,
	setMode,
} from "../../model/document.ts";
import { holdsObject } from "../../model/drawing.ts";
import type { MenuAction } from "../../model/menu-action.ts";
import { type OpenDocument, openDocument } from "../../model/open-document.ts";
import { comparePassagePlaces, type PassagePlace, passagePlace } from "../../model/passages.ts";
import { paragraphAt, sameWhere } from "../../model/places.ts";
import { isTrackingLocked } from "../../model/protection.ts";
import {
	cursorPlace,
	isEmpty,
	rangeOf,
	type Selection,
	type TextSelection,
} from "../../model/selection.ts";
import {
	everyChange,
	type Settling,
	settleChanges,
	settledSelection,
} from "../../model/settle-changes.ts";
import { selectedParts, type TextPart } from "../../model/text-parts.ts";
import { t } from "../../text.ts";

const ACCEPT = {
	here: "tracking.accept",
	next: "tracking.accept-next",
	shown: "tracking.accept-shown",
	all: "tracking.accept-all",
} as const;
const REJECT = {
	here: "tracking.reject",
	next: "tracking.reject-next",
	shown: "tracking.reject-shown",
	all: "tracking.reject-all",
} as const;
const PREVIOUS = "tracking.previous";
const NEXT = "tracking.next";
const SELECT = "tracking.select";

/** The changes that a command settles, whichever way. */
type Chosen = Omit<Settling, "accept">;

// Which changes

/** The change with a number in the state's list. Throws when none has it. */
function changeNumbered(args: Arguments): TrackedChange {
	const number = wholeNumber(args, "change");
	const change = trackedChanges(currentDocument())[number - 1];
	if (change === undefined) throw new Error(t("problem.no-tracked-change", { number }));
	return change;
}

function wholeChanges(changes: readonly TrackedChange[]): Chosen {
	const records = new Set(changes.flatMap(({ elements }) => elements));
	return {
		settles: (record) => records.has(record),
		parts: (document) =>
			trackedChanges(document)
				.filter(({ elements }) => elements.some((record) => records.has(record)))
				.flatMap(({ parts }) => parts),
	};
}

/** The change that a place is in, the innermost, or else one that ends there. */
function changeAt(document: OpenDocument, place: PressPlace): TrackedChange | undefined {
	const { element } = paragraphAt(document, place);
	const { offset } = place;
	const isHere = (holds: (part: TextPart) => boolean) => (change: TrackedChange) =>
		change.parts.some((part) => part.paragraph.element === element && holds(part));
	const changes = trackedChanges(document);
	const inside = changes.findLast(
		isHere(({ from, to, mark }) => from <= offset && (offset < to || (mark && offset === to))),
	);
	return inside ?? changes.findLast(isHere(({ to }) => to === offset));
}

/** Where the objects that are selected are anchored in the text. */
function anchorsOf(document: OpenDocument, names: readonly string[]): PressPlace[] {
	return document.drawings
		.filter(({ drawing }) => names.some((name) => holdsObject(drawing, name)))
		.map(({ paragraph, offset }) => {
			return { in: paragraph.story.where, paragraph: paragraph.number, offset };
		});
}

/** The places that stand for a selection without any text: the cursor's, or those of the selected objects. */
function pointsOf(document: OpenDocument, selected: Selection): PressPlace[] | undefined {
	if (selected.kind === "objects") return anchorsOf(document, selected.names);
	if (selected.kind === "cells" || !isEmpty(selected)) return undefined;
	return [{ in: selected.in, ...selected.head }];
}

/** The changes that any of some parts of the text is in. */
function changesIn(document: OpenDocument, chosen: readonly TextPart[]): TrackedChange[] {
	const byParagraph = Map.groupBy(chosen, ({ paragraph }) => paragraph.element);
	return trackedChanges(document).filter(({ parts }) =>
		parts.some(({ paragraph, from, to, mark }) => {
			const here = byParagraph.get(paragraph.element) ?? [];
			return here.some((part) => (from < part.to && part.from < to) || (mark && part.mark));
		}),
	);
}

/** The changes at the cursor, on the selected objects or in any of several selected ranges, or what the selection holds of its changes. */
function chosenHere(): Chosen {
	const document = currentDocument();
	const selected = selection();
	const points = pointsOf(document, selected);
	if (points !== undefined) {
		return wholeChanges(points.flatMap((place) => changeAt(document, place) ?? []));
	}
	if (selected.kind === "text" && hasSeveralRanges(selected)) {
		return wholeChanges(changesIn(document, selectedParts(document, selected)));
	}
	return { settles: () => true, parts: (current) => selectedParts(current, selected) };
}

/** Whether a tracked change is at the cursor or in the selection. */
function hasChangeHere(): boolean {
	const document = currentDocument();
	return changesIn(document, chosenHere().parts(document)).length > 0;
}

// Going from change to change

/** The selection that a change's text makes. A mark that no paragraph follows cannot be selected, so the cursor goes to it. */
function selectionOf({ state, parts }: TrackedChange): TextSelection {
	const last = parts.at(-1);
	const anchor = { paragraph: state.paragraph, offset: state.start };
	if (last === undefined) return { kind: "text", in: state.in, anchor, head: anchor };
	const { paragraph, to, mark } = last;
	const { blocks } = paragraph.story;
	const isFollowed = mark && blocks[blocks.indexOf(paragraph) + 1]?.kind === "paragraph";
	const head = isFollowed
		? { paragraph: paragraph.number + 1, offset: 0 }
		: { paragraph: paragraph.number, offset: to };
	return { kind: "text", in: state.in, anchor, head };
}

/** Where a selection starts and ends among all the texts of a document. */
function edgesOf(document: OpenDocument, selected: Selection) {
	const edges = (from: PressPlace | undefined, to = from) => {
		const start: PassagePlace =
			from === undefined ? { passage: 0, offset: 0 } : passagePlace(document, from);
		return { start, end: to === undefined ? start : passagePlace(document, to) };
	};
	if (selected.kind === "objects") {
		const anchors = anchorsOf(document, selected.names);
		return edges(anchors[0], anchors.at(-1));
	}
	if (selected.kind === "cells") return edges(cursorPlace(selected));
	const { in: where, paragraph, start, to, end } = rangeOf(selected);
	return edges({ in: where, paragraph, offset: start }, { in: where, paragraph: to, offset: end });
}

function isSameRange(one: PressRange, other: PressRange): boolean {
	const isSameSpots =
		one.paragraph === other.paragraph &&
		one.start === other.start &&
		one.to === other.to &&
		one.end === other.end;
	return isSameSpots && sameWhere(one.in, other.in);
}

/** The selection of the change after what is selected, or of the one before, going on from the other end of the document. Undefined when it has none. */
function besideSelection(
	document: OpenDocument,
	selected: Selection,
	step: 1 | -1,
): TextSelection | undefined {
	const all = trackedChanges(document).map(selectionOf);
	const { start, end } = edgesOf(document, selected);
	const isSelected = (each: TextSelection) =>
		selected.kind === "text" && isSameRange(rangeOf(each), rangeOf(selected));
	const isAfter = (each: TextSelection) =>
		!isSelected(each) && comparePassagePlaces(edgesOf(document, each).start, end) >= 0;
	const isBefore = (each: TextSelection) =>
		!isSelected(each) && comparePassagePlaces(edgesOf(document, each).end, start) <= 0;
	return step > 0 ? (all.find(isAfter) ?? all[0]) : (all.findLast(isBefore) ?? all.at(-1));
}

function goBeside(step: 1 | -1): void {
	const beside = besideSelection(currentDocument(), selection(), step);
	if (beside === undefined) throw new Error(t("problem.no-changes"));
	select(beside);
}

// Accepting and rejecting

interface Settled {
	/** What the Undo list calls it. */
	readonly name: string;
	readonly settling: Settling;
	/** Whether the next change is selected after it. */
	readonly goesOn?: boolean;
	repeat(): void;
}

/** Accepts or rejects changes as one step, and tells whether there were any. */
function settle({ name, settling, goesOn = false, repeat }: Settled): boolean {
	const before = currentDocument();
	const selected = selection();
	const pack = settleChanges(before, settling);
	if (pack === before.pack) return false;
	const after = withHeaderAt(openDocument(pack), cursorPlace(selected)?.in ?? null);
	const carried = settledSelection(before, after, selected, settling);
	const next = goesOn ? besideSelection(after, carried, 1) : undefined;
	applyEdit({ name, pack, selection: next ?? carried, repeat });
	return true;
}

function settleHere(accept: boolean, args: Arguments): void {
	const chosen = args.change === undefined ? chosenHere() : wholeChanges([changeNumbered(args)]);
	const isSettled = settle({
		name: accept ? t("changes.accept-this") : t("changes.reject-change"),
		settling: { ...chosen, accept },
		repeat: () => settleHere(accept, {}),
	});
	if (!isSettled) throw new Error(t("problem.no-change-here"));
}

function settleAndGoOn(accept: boolean): void {
	const isSettled = settle({
		name: accept ? t("changes.accept-next") : t("changes.reject-next"),
		settling: { ...chosenHere(), accept },
		goesOn: true,
		repeat: () => settleAndGoOn(accept),
	});
	if (!isSettled) goBeside(1);
}

function settleShown(accept: boolean): void {
	const shown = trackedChanges(currentDocument()).filter(({ state }) => state.shown);
	const isSettled = settle({
		name: accept ? t("changes.accept-shown") : t("changes.reject-shown"),
		settling: { ...wholeChanges(shown), accept },
		repeat: () => settleShown(accept),
	});
	if (!isSettled) throw new Error(t("problem.no-changes"));
}

function settleAll(accept: boolean, args: Arguments): void {
	const stop = flag(args, "stop");
	batch(() => {
		const isSettled = settle({
			name: accept ? t("changes.accept-all") : t("changes.reject-all"),
			settling: { ...everyChange(), accept },
			repeat: () => settleAll(accept, args),
		});
		if (stop) setMode("Editing");
		else if (!isSettled) throw new Error(t("problem.no-changes"));
	});
}

/** Whether changes can be neither accepted nor rejected. */
function isLocked(): boolean {
	return isReadOnly() || isTrackingLocked();
}

/** Whether a shape or a SmartArt graphic is selected, with which nothing is rejected. */
function isShapeSelected(): boolean {
	const selected = selection();
	if (selected.kind !== "objects") return false;
	return currentDocument().drawings.some(
		({ drawing }) =>
			["shape", "smartart"].includes(drawing.kind) &&
			selected.names.some((name) => holdsObject(drawing, name)),
	);
}

function settlingCommands(
	ids: typeof ACCEPT | typeof REJECT,
	accept: boolean,
	disabled: () => boolean,
): Record<string, Command> {
	return {
		[ids.here]: { run: (args) => settleHere(accept, args), disabled },
		[ids.next]: { run: () => settleAndGoOn(accept), disabled },
		[ids.shown]: { run: () => settleShown(accept), disabled },
		[ids.all]: { run: (args) => settleAll(accept, args), disabled },
	};
}

export const commands: Commands = {
	...settlingCommands(ACCEPT, true, isLocked),
	...settlingCommands(REJECT, false, () => isLocked() || isShapeSelected()),
	[PREVIOUS]: { run: () => goBeside(-1) },
	[NEXT]: { run: () => goBeside(1) },
	[SELECT]: { run: (args) => select(selectionOf(changeNumbered(args))) },
};

// The interface

/** The Changes item of the Review menu, and what a right-click on a tracked change offers, as the session's state has them now. */
export function changeActions(session: HeadlessSession, state: CommandState) {
	const { plain } = commandActions(session, state);
	const stopping = (command: string, label: string): MenuAction => ({
		...plain(command, label),
		run: () => void runCommand(session, command, { stop: true }),
	});
	const accept: MenuAction = {
		label: t("changes.accept"),
		disabled: state.disabled.includes(ACCEPT.here),
		submenu: [
			plain(ACCEPT.next, t("changes.accept-next")),
			plain(ACCEPT.here, t("changes.accept-this")),
			plain(ACCEPT.shown, t("changes.accept-shown")),
			plain(ACCEPT.all, t("changes.accept-all")),
			stopping(ACCEPT.all, t("changes.accept-all-stop")),
		],
	};
	const reject: MenuAction = {
		label: t("changes.reject"),
		disabled: state.disabled.includes(REJECT.here),
		submenu: [
			plain(REJECT.next, t("changes.reject-next")),
			plain(REJECT.here, t("changes.reject-change")),
			plain(REJECT.shown, t("changes.reject-shown")),
			plain(REJECT.all, t("changes.reject-all")),
			stopping(REJECT.all, t("changes.reject-all-stop")),
		],
	};
	const menu: MenuAction = {
		label: t("changes.menu"),
		submenu: [
			accept,
			reject,
			plain(PREVIOUS, t("changes.previous")),
			plain(NEXT, t("changes.next")),
		],
	};
	/** `track` is the item that switches Track Changes, which comes after those of the change. */
	const context = (track: MenuAction): MenuAction[] => {
		if (!hasChangeHere()) return [];
		return [
			plain(ACCEPT.here, t("changes.accept-change")),
			plain(REJECT.here, t("changes.reject-change")),
			track,
		];
	};
	return { menu, context };
}
