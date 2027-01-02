import type { HeadlessSession } from "@openware/tool-sdk/headless";
import type { Arguments, Command, Commands } from "../../model/command.ts";
import { type CommandState, commandActions, runCommand } from "../../model/command-actions.ts";
import { currentDocument } from "../../model/document.ts";
import { formatParagraphs, hasNoParagraph } from "../../model/format-paragraphs.ts";
import {
	type Indent,
	MOST_INDENT,
	movedIn,
	movedOut,
	withIndentMoved,
	withLevelMoved,
} from "../../model/indents.ts";
import type { MenuAction } from "../../model/menu-action.ts";
import { paragraphDialogAction } from "../../model/paragraph-dialog.ts";
import type { Direction } from "../../model/paragraph-direction.ts";
import { writtenIndent } from "../../model/paragraph-look.ts";
import { previousStop } from "../../model/tab-stops.ts";
import { t } from "../../text.ts";
import { draggedIndent, type Marker } from "./logic/dragged-indent.ts";

/** What a command makes of an indent where the default tab stops are `every` points apart. */
type IndentChange = (indent: Indent, every: number) => Indent;

/** The markers of the ruler in the order the Tab key goes through them. */
export const MARKERS: readonly Marker[] = ["first-line", "hanging", "left", "right"];

function increased(indent: Indent, every: number): Indent {
	return { ...indent, left: movedIn(indent.left, every) };
}

function decreased(indent: Indent, every: number): Indent {
	return { ...indent, left: movedOut(indent.left, every) };
}

/** An indent with every line but the first moved in to the next stop. */
function hung(indent: Indent, every: number): Indent {
	return draggedIndent(indent, "hanging", movedIn(indent.left, every));
}

/** An indent with every line but the first moved out to the previous stop, no further than the first one. */
function lessHung(indent: Indent, every: number): Indent {
	const { left, firstLine } = indent;
	if (firstLine >= 0) return indent;
	const stop = Math.max(left + firstLine, previousStop(left, every));
	return draggedIndent(indent, "hanging", stop);
}

/** The command that moves the paragraphs' indents, or with `step` its list items by that many levels instead. */
function indentCommand(name: () => string, change: IndentChange, step?: 1 | -1): Command {
	return {
		run() {
			const { defaultTab } = currentDocument();
			formatParagraphs(name(), (own, { look, list }) => {
				if (list !== undefined && step !== undefined) return withLevelMoved(own, list, step);
				const indent = writtenIndent(look);
				return withIndentMoved(own, indent, change(indent, defaultTab));
			});
		},
		disabled: hasNoParagraph,
	};
}

/** The marker by its side of the page, from the one by where a paragraph starts, or the other way round: in a right-to-left paragraph left and right trade places. */
export function turnedMarker(marker: Marker, direction: Direction): Marker {
	if (direction === "left-to-right") return marker;
	if (marker === "left") return "right";
	return marker === "right" ? "left" : marker;
}

/** What a marker of the ruler is called. */
export function markerName(marker: Marker): string {
	return t(`indents.marker-${marker}`);
}

function markerArgument({ marker }: Arguments): Marker {
	const chosen = MARKERS.find((each) => each === marker);
	if (chosen !== undefined) return chosen;
	throw new Error(t("problem.choice", { name: "marker", choices: MARKERS.join(", ") }));
}

function positionArgument({ position }: Arguments): number {
	if (typeof position === "number" && Math.abs(position) <= MOST_INDENT) return position;
	throw new Error(t("problem.indent-between", { least: -MOST_INDENT, most: MOST_INDENT }));
}

const dragIndent: Command = {
	run(args) {
		const marker = markerArgument(args);
		const position = positionArgument(args);
		formatParagraphs(markerName(marker), (own, { look }) => {
			const indent = writtenIndent(look);
			const dragged = draggedIndent(indent, turnedMarker(marker, look.direction), position);
			return withIndentMoved(own, indent, dragged);
		});
	},
	disabled: hasNoParagraph,
};

export const commands: Commands = {
	"paragraph.increase-indent": indentCommand(() => t("indents.increase"), increased, 1),
	"paragraph.decrease-indent": indentCommand(() => t("indents.decrease"), decreased, -1),
	"paragraph.hanging-indent": indentCommand(() => t("indents.hanging"), hung),
	"paragraph.reduce-hanging-indent": indentCommand(() => t("indents.reduce-hanging"), lessHung),
	"paragraph.drag-indent": dragIndent,
};

/** The actions of the Paragraph toolbar, the Indents menu and the keys, as the session's state has them now. */
export function indentActions(session: HeadlessSession, state: CommandState) {
	const { plain } = commandActions(session, state);
	return {
		increase: plain("paragraph.increase-indent", t("indents.increase"), "Ctrl+M"),
		decrease: plain("paragraph.decrease-indent", t("indents.decrease"), "Ctrl+Shift+M"),
		hanging: plain("paragraph.hanging-indent", t("indents.hanging"), "Ctrl+T"),
		reduceHanging: plain(
			"paragraph.reduce-hanging-indent",
			t("indents.reduce-hanging"),
			"Ctrl+Shift+T",
		),
		options: paragraphDialogAction(state, t("indents.options")),
	} satisfies Readonly<Record<string, MenuAction>>;
}

/** Drops a marker of the ruler at a position in points. */
export function dropMarker(session: HeadlessSession, marker: Marker, position: number): void {
	void runCommand(session, "paragraph.drag-indent", { marker, position });
}
