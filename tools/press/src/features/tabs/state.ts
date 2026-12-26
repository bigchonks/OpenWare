import type { HeadlessSession, PressTabStop } from "@openware/tool-sdk/headless";
import { createSignal } from "solid-js";
import { choice, numberWithin } from "../../model/arguments.ts";
import type { Arguments, Command, Commands } from "../../model/command.ts";
import { runCommand } from "../../model/command-actions.ts";
import { currentDocument } from "../../model/document.ts";
import {
	formatParagraphs,
	hasNoParagraph,
	selectedParagraphs,
} from "../../model/format-paragraphs.ts";
import type { OpenDocument } from "../../model/open-document.ts";
import type { OfficePackage } from "../../model/package.ts";
import {
	areSameStops,
	isStopAt,
	namedStops,
	TAB_ALIGNMENTS,
	TAB_LEADERS,
	type TabAlignment,
	withTabStops,
} from "../../model/paragraph-tabs.ts";
import { withoutProperties } from "../../model/properties.ts";
import { withSetting } from "../../model/settings.ts";
import type { ParagraphBlock } from "../../model/stories.ts";
import { closeTabsDialog } from "../../model/tabs-dialog.ts";
import { POINTS_PER_CENTIMETRE, twipsOf } from "../../model/units.ts";
import { element, type XmlElement } from "../../model/xml.ts";
import { t } from "../../text.ts";
import { editedStops, type StopChanges } from "./logic/edited-stops.ts";

const FORMAT = "format.tabs";
const ADD = "paragraph.add-tab";
const MOVE = "paragraph.move-tab";

/** The furthest a tab stop goes to either side, in points. */
export const MOST_POSITION = 1584;
export const DEFAULT_STOPS_RANGE = [1, 1584] as const;

/** What the Tabs dialog changes. */
export interface TabChanges extends StopChanges {
	/** How far apart the document's default tab stops are, in points, where that is changed. */
	readonly defaultStops?: number | undefined;
}

export const NO_CHANGES: TabChanges = { clear: [], stops: [] };

/** The alignment that a click on the ruler sets a tab stop with. */
const [chosenAlignment, setChosenAlignment] = createSignal<TabAlignment>("Left");

export { chosenAlignment };

/** Goes on to the next alignment for a click on the ruler, and from the last one to the first. */
export function chooseNextAlignment(): void {
	const next = TAB_ALIGNMENTS.indexOf(chosenAlignment()) + 1;
	setChosenAlignment(TAB_ALIGNMENTS[next] ?? "Left");
}

// Arguments

function positionOf(value: unknown): number {
	const message = t("problem.tab-position", { least: -MOST_POSITION, most: MOST_POSITION });
	const position = numberWithin(value, [-MOST_POSITION, MOST_POSITION], message);
	if (position === undefined) throw new Error(message);
	return position;
}

function alignmentOf(args: Arguments): TabAlignment {
	return choice(args, "alignment", { choices: TAB_ALIGNMENTS, usual: "Left" });
}

function stopOf(value: unknown): PressTabStop {
	if (typeof value !== "object" || value === null) throw new Error(t("problem.tab-stops"));
	const args: Arguments = { ...value };
	return {
		position: positionOf(args.position),
		alignment: alignmentOf(args),
		leader: choice(args, "leader", { choices: TAB_LEADERS, usual: "None" }),
	};
}

function stopsOf({ stops = [] }: Arguments): PressTabStop[] {
	if (!Array.isArray(stops)) throw new Error(t("problem.tab-stops"));
	return stops.map(stopOf);
}

function clearOf({ clear = [] }: Arguments): StopChanges["clear"] {
	if (clear === "all") return clear;
	if (!Array.isArray(clear)) throw new Error(t("problem.tab-clear"));
	return clear.map(positionOf);
}

function defaultStopsOf({ defaultStops }: Arguments): number | undefined {
	const [least, most] = DEFAULT_STOPS_RANGE;
	const field = t("tabs.default-stops");
	const message = t("problem.field-points", { field, least, most });
	return numberWithin(defaultStops, DEFAULT_STOPS_RANGE, message);
}

function changesOf(args: Arguments): TabChanges {
	return { clear: clearOf(args), stops: stopsOf(args), defaultStops: defaultStopsOf(args) };
}

// Paragraphs

/** The tab stops in force in a paragraph. */
function stopsIn(block: ParagraphBlock): PressTabStop[] {
	return namedStops(currentDocument().looks.paragraph(block).look.tabs);
}

/** The tab stops that a paragraph with its own properties `own` has from its style alone. */
function inheritedStops(block: ParagraphBlock, own: XmlElement): PressTabStop[] {
	const bare = element("w:p", {}, [withoutProperties(own, "w:tabs")]);
	return stopsIn({ ...block, element: bare });
}

/** The tab stops of the first selected paragraph, which the ruler shows. */
export function firstStops(): PressTabStop[] {
	const [first] = selectedParagraphs();
	return first === undefined ? [] : stopsIn(first);
}

/** The tab stops that all the selected paragraphs have. */
function sharedStops(): PressTabStop[] {
	const [first = [], ...others] = selectedParagraphs().map(stopsIn);
	return first.filter((stop) =>
		others.every((stops) => stops.some((each) => areSameStops([each], [stop]))),
	);
}

/** The document's package with its default tab stops `defaultStops` apart, or as it is where they are. */
function withDefaultStops(
	{ pack, main, defaultTab }: OpenDocument,
	defaultStops: number = defaultTab,
): OfficePackage {
	const wanted = twipsOf(defaultStops);
	if (wanted === twipsOf(defaultTab)) return pack;
	return withSetting(pack, main, element("w:defaultTabStop", { "w:val": wanted }));
}

/** Changes the tab stops of the selected paragraphs, and how far apart the document's default ones are, as one step to undo. */
function changeStops(
	name: string,
	change: (before: readonly PressTabStop[]) => readonly PressTabStop[],
	defaultStops?: number,
): void {
	formatParagraphs(
		name,
		(own, { look }, block) => {
			const before = namedStops(look.tabs);
			const wanted = change(before);
			if (areSameStops(before, wanted)) return own;
			return withTabStops(own, { inherited: inheritedStops(block, own), wanted });
		},
		(root) => root,
		(document) => withDefaultStops(document, defaultStops),
	);
}

// The commands

/** What the Tabs dialog shows once some changes are made in it. */
export function shownTabs(changes: TabChanges) {
	return {
		stops: editedStops(sharedStops(), changes),
		defaultStops: changes.defaultStops ?? currentDocument().defaultTab,
	};
}

const format: Command = {
	run(args) {
		const changes = changesOf(args);
		changeStops(t("tabs.title"), (before) => editedStops(before, changes), changes.defaultStops);
	},
	disabled: hasNoParagraph,
	dialog: (typed) => {
		const changes = changesOf(typed);
		return { ...shownTabs(changes), clear: changes.clear };
	},
};

const add: Command = {
	run(args) {
		const position = positionOf(args.position);
		const stop: PressTabStop = { position, alignment: alignmentOf(args), leader: "None" };
		changeStops(t("tabs.add"), (before) => editedStops(before, { clear: [], stops: [stop] }));
	},
	disabled: hasNoParagraph,
};

/** Tab stops with the one at `position` moved to another place, or taken away without one. */
function movedStops(
	before: readonly PressTabStop[],
	position: number,
	to: number | undefined,
): readonly PressTabStop[] {
	const moved = before.find((stop) => isStopAt(stop, position));
	if (moved === undefined) return before;
	const stops = to === undefined ? [] : [{ ...moved, position: to }];
	return editedStops(before, { clear: [position], stops });
}

const move: Command = {
	run(args) {
		const position = positionOf(args.position);
		const to = args.to === undefined ? undefined : positionOf(args.to);
		const isThere = (block: ParagraphBlock) =>
			stopsIn(block).some((stop) => isStopAt(stop, position));
		if (!selectedParagraphs().some(isThere)) {
			throw new Error(t("problem.no-tab-stop", { position }));
		}
		const name = to === undefined ? t("tabs.clear-stop") : t("tabs.move");
		changeStops(name, (before) => movedStops(before, position, to));
	},
	disabled: hasNoParagraph,
};

export const commands: Commands = { [FORMAT]: format, [ADD]: add, [MOVE]: move };

// The interface

/** A position or a length in points as the ruler and the Tabs dialog write it. */
export function lengthText(points: number): string {
	return t("ruler.length", { length: (points / POINTS_PER_CENTIMETRE).toFixed(2) });
}

/** Makes the changes of the Tabs dialog and closes it. On a problem it stays open and shows that. */
export async function acceptTabs(session: HeadlessSession, changes: TabChanges): Promise<void> {
	try {
		await session.run(FORMAT, { ...changes });
		closeTabsDialog();
	} catch {
		// The dialog shows the problem that the session's state now holds.
	}
}

/** Sets a tab stop where the ruler is clicked, with the alignment chosen for it. */
export function addStop(session: HeadlessSession, position: number): void {
	void runCommand(session, ADD, { position, alignment: chosenAlignment() });
}

/** Moves a tab stop to where it is dropped, or takes it away where that is off the ruler. */
export function dropStop(session: HeadlessSession, position: number, to?: number): void {
	void runCommand(session, MOVE, { position, ...(to !== undefined && { to }) });
}
