import type { HeadlessSession } from "@openware/tool-sdk/headless";
import { batch } from "solid-js";
import { optionalFlag, optionalText, requiredChoice } from "../../model/arguments.ts";
import { changesIn, changesInParagraph, type ParagraphChange } from "../../model/changes.ts";
import type { Arguments, Commands } from "../../model/command.ts";
import { type CommandState, commandActions } from "../../model/command-actions.ts";
import { type EditingMode, setMode } from "../../model/document.ts";
import { readInline } from "../../model/inline.ts";
import type { PlacedLine } from "../../model/layout.ts";
import { areaInLine } from "../../model/lines.ts";
import type { MenuAction } from "../../model/menu-action.ts";
import { objectAround } from "../../model/places.ts";
import { isTrackingLocked } from "../../model/protection.ts";
import { shownLayout } from "../../model/shown-layout.ts";
import { GUEST, isTracking, setAuthor } from "../../model/tracking.ts";
import { isReading } from "../../model/view.ts";
import { t } from "../../text.ts";

const TRACK = "tracking.track-changes";
const MODE = "tracking.mode";

/** How a document can be worked on, in the order of the Mode box. */
export const MODES: readonly EditingMode[] = ["Editing", "Reviewing", "Viewing"];

/** The longest name that Word records changes under. */
const LONGEST_NAME = 255;

/** Starts a session, whose changes are a guest's until a command names someone. */
export function startTracking(): void {
	setAuthor(GUEST);
}

/** The name that a command gives to record changes under, or undefined for none. */
function authorArgument(args: Arguments): string | undefined {
	const name = optionalText(args, "author")
		?.replace(/\p{Cc}/gu, "")
		.trim();
	if (name === undefined || (name !== "" && name.length <= LONGEST_NAME)) return name;
	throw new Error(t("problem.author", { most: LONGEST_NAME }));
}

function trackChanges(args: Arguments): void {
	const on = optionalFlag(args, "on") ?? !isTracking();
	const author = authorArgument(args);
	batch(() => {
		if (author !== undefined) setAuthor(author);
		setMode(on ? "Reviewing" : "Editing");
	});
}

export const commands: Commands = {
	[TRACK]: {
		run: trackChanges,
		disabled: () => isTrackingLocked() || isReading(),
		pressed: () => (isTracking() ? t("tracking.track-changes") : undefined),
	},
	[MODE]: {
		run(args) {
			setMode(requiredChoice(args, "mode", MODES));
		},
		disabled: isTrackingLocked,
	},
};

// What the interface shows

/** Whether the Mode box cannot be used now. */
export function isModeFixed(state: CommandState): boolean {
	return state.disabled.includes(MODE);
}

/** The status bar's toggle, whose keys work everywhere, and the Review menu's submenu. */
export function trackingActions(session: HeadlessSession, state: CommandState) {
	const { toggle } = commandActions(session, state);
	const button = toggle(TRACK, t("tracking.track-changes"), "Ctrl+Shift+E");
	const everyone: MenuAction = { ...button, label: t("tracking.for-everyone") };
	const menu: MenuAction = { label: t("tracking.menu"), submenu: [everyone] };
	return { button, menu };
}

/** The theme's colours for authors, in the order they first appear. */
const AUTHOR_COLOURS = ["accent", "success", "warning", "danger", "info"] as const;

type AuthorColour = (typeof AUTHOR_COLOURS)[number];

function colourOf(author: string): AuthorColour {
	const authors = new Set(changesIn(shownLayout().document).map((change) => change.author));
	const at = [...authors].indexOf(author);
	return AUTHOR_COLOURS[Math.max(0, at) % AUTHOR_COLOURS.length] ?? "accent";
}

/** A tracked change in a line, in points from the left edge of the line's column and its top. */
interface ChangeArea {
	/** What it is called whatever its kind, and the name that tells its kind where it has one. */
	readonly name: string;
	readonly kindName: string | undefined;
	readonly colour: AuthorColour;
	/** The line that its text is marked with: under what is inserted and through what is deleted. */
	readonly line: "under" | "through" | "none";
	readonly left: number;
	readonly width: number;
	readonly top: number;
	/** The size of its text. */
	readonly size: number;
}

/** The width that a paragraph's mark shows its change in, in sizes of its text. */
const MARK_WIDTH = 0.6;

function kindName({ kind, author }: ParagraphChange): string | undefined {
	if (kind === "Inserted") return t("tracking.inserted-by", { author });
	if (kind === "Formatted") return t("tracking.formatted-by", { author });
	return kind === "Deleted" ? t("tracking.deleted-by", { author }) : undefined;
}

function lineOf({ kind }: ParagraphChange): ChangeArea["line"] {
	if (kind === "Formatted") return "none";
	return kind === "Deleted" || kind === "Moved from" ? "through" : "under";
}

/** What the parts of one change share. */
function lookOf(change: ParagraphChange) {
	const { author } = change;
	return {
		name: t("tracking.changed-by", { author }),
		colour: colourOf(author),
		line: lineOf(change),
	};
}

/** The text of a change that a line shows. */
function textArea({ box: { line } }: PlacedLine, change: ParagraphChange): ChangeArea[] {
	const area = areaInLine(line, change);
	if (area === undefined) return [];
	const start = Math.max(change.start, line.start);
	const segment = line.segments.findLast((each) => each.start <= start);
	const size = segment?.look.size ?? line.height;
	const place = { ...area, size, top: line.baseline - size };
	return [{ ...lookOf(change), ...place, kindName: kindName(change) }];
}

/** The paragraph's mark that a change holds, after the last line of the paragraph. */
function markArea({ box: { block, line } }: PlacedLine, change: ParagraphChange): ChangeArea[] {
	const { length } = readInline(block.element).text;
	if (change.end <= length || line.ended !== "paragraph") return [];
	const { size } = shownLayout().document.looks.paragraph(block).mark;
	const place = { left: line.left + line.width, width: size * MARK_WIDTH };
	return [
		{
			...lookOf(change),
			...place,
			...{ size, top: line.baseline - size },
			kindName: t("tracking.mark-changed-by", { author: change.author }),
		},
	];
}

/** The tracked changes that a line shows. */
export function changeAreas(placed: PlacedLine): ChangeArea[] {
	return changesInParagraph(placed.box.block.element).flatMap((change) => [
		...textArea(placed, change),
		...markArea(placed, change),
	]);
}

/** How far left of the text the bar beside a changed line stands. */
const BAR_DISTANCE = 12;

/** Where the bar beside a changed line stands: in the page's left margin, or beside the text of an object. */
export function barPlace({ box: { block }, page, left }: PlacedLine): number {
	const margin = shownLayout().pages[page]?.margins.left ?? 0;
	const isInObject = objectAround(block.story.where) !== undefined;
	return (isInObject ? 0 : Math.min(margin - left, 0)) - BAR_DISTANCE;
}
