import type { HeadlessSession } from "@openware/tool-sdk/headless";
import { createSignal } from "solid-js";
import type { Command, Commands } from "../../model/command.ts";
import { type CommandState, commandActions } from "../../model/command-actions.ts";
import { objectNamed } from "../../model/delete-objects.ts";
import { applyEdit, currentDocument, isReadOnly, selection } from "../../model/document.ts";
import { endHighlighter } from "../../model/highlighter.ts";
import type { MenuAction } from "../../model/menu-action.ts";
import {
	hasNoLook,
	objectsPainted,
	type PickedObject,
	pickObject,
} from "../../model/object-painting.ts";
import type { OfficePackage } from "../../model/package.ts";
import {
	endPainter,
	type PainterMode,
	painter,
	paintsNow,
	setPainter,
} from "../../model/painter.ts";
import { setBorderTool } from "../../model/table-pen.ts";
import { type PickedText, pickText, textPainted } from "../../model/text-painting.ts";
import { t } from "../../text.ts";

const PAINTER = "format.painter";
const LOCKED = "format.painter-locked";
const COPY = "format.copy-formatting";
const PASTE = "format.paste-formatting";

/** The commands that select what the painter gives its formatting to. */
const SELECTING = new Set([
	...["text.select", "text.place", "select.unit"],
	...["table.select", "object.select"],
]);

/** The kinds of object that have no formatting to copy. */
const UNPAINTED: ReadonlySet<string> = new Set(["chart", "smartart"]);

/** The formatting copied last, from text or from an object. */
interface Picked {
	readonly text?: PickedText | undefined;
	readonly object?: PickedObject | undefined;
}

const [picked, setPicked] = createSignal<Picked | null>(null);

/** Starts a session with the painter off and no formatting copied. */
export function startPainter(): void {
	endPainter();
	setPicked(null);
}

// Copying

/** Whether objects are selected that have no formatting to copy. */
function hasNothingToPick(): boolean {
	const selected = selection();
	if (selected.kind !== "objects") return false;
	const document = currentDocument();
	const isUnpainted = (name: string) =>
		UNPAINTED.has(objectNamed(document, name)?.drawing.kind ?? "");
	return selected.names.some(isUnpainted) || hasNoLook(document, selected.names);
}

/** Keeps the formatting of what is selected, to give to other text or objects. */
function copyFormatting(): void {
	const document = currentDocument();
	const selected = selection();
	setPicked(
		selected.kind === "objects"
			? { object: pickObject(document, selected.names) }
			: { text: pickText(document, selected) },
	);
}

// Giving

/** The document's package with what is selected in the copied formatting, or undefined where nothing selected takes it. */
function painted({ text, object }: Picked): OfficePackage | undefined {
	const document = currentDocument();
	const selected = selection();
	if (text !== undefined) return textPainted(document, selected, text);
	if (object === undefined || selected.kind !== "objects") return undefined;
	return objectsPainted(document, selected.names, object);
}

/** Gives copied formatting to what is selected, as one step of Undo. Tells whether anything selected took it. */
function give(name: string, formatting: Picked | null): boolean {
	if (formatting === null || isReadOnly()) return false;
	const pack = painted(formatting);
	if (pack === undefined) return false;
	const repeat = () => void give(name, formatting);
	applyEdit({ name, pack, selection: selection(), repeat });
	return true;
}

/** Has the painter give its formatting to what the command `id` has just selected. */
export function paintAfter(id: string): void {
	if (!SELECTING.has(id) || !paintsNow()) return;
	const isTaken = give(t("format-painter.painter"), picked());
	if (isTaken && painter() === "once") endPainter();
}

/** The command that turns the painter on, or off again where `isOn` tells that it is on this way. */
function painterCommand(mode: PainterMode, isOn: () => boolean): Command {
	return {
		run() {
			if (isOn()) {
				endPainter();
				return;
			}
			copyFormatting();
			endHighlighter();
			setBorderTool(null);
			setPainter(mode);
		},
		disabled: () => isReadOnly() || hasNothingToPick(),
	};
}

export const commands: Commands = {
	[PAINTER]: {
		...painterCommand("once", isPainting),
		pressed: () => (isPainting() ? t("format-painter.painter") : undefined),
	},
	[LOCKED]: painterCommand("locked", () => painter() === "locked"),
	[COPY]: { run: copyFormatting, disabled: hasNothingToPick },
	[PASTE]: {
		run: () => void give(t("format-painter.paste"), picked()),
		disabled: () => isReadOnly() || picked() === null,
	},
};

/** Whether the painter is on. */
export function isPainting(): boolean {
	return painter() !== "off";
}

/** What the interface shows of the session's state for the painter. */
export interface PainterState extends CommandState {
	readonly painter: PainterMode;
}

/** The painter's items of the Format menu, its button and its keys, as the session's state has them now. */
export function painterActions(session: HeadlessSession, state: PainterState) {
	const { plain, toggle } = commandActions(session, state);
	const once = toggle(PAINTER, t("format-painter.painter"));
	const locked: MenuAction = {
		...plain(LOCKED, t("format-painter.locked")),
		checked: state.painter === "locked",
	};
	const copy = plain(COPY, t("format-painter.copy"), "Ctrl+Alt+C");
	const paste = plain(PASTE, t("format-painter.paste"), "Ctrl+Alt+V");
	const end = plain("select.none", t("format-painter.painter"), "Escape");
	return {
		once,
		locked,
		menu: [once, locked, copy, paste],
		keys: { copy, paste, ...(state.painter === "off" ? {} : { end }) },
	};
}
