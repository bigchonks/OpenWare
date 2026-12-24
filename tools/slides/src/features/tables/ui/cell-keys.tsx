import { listen } from "../../../model/listen.ts";
import { editedTable } from "../../../model/object-selection.ts";
import { runCommand, type Session } from "../../../model/session.ts";
import { placeCursor } from "../../../shared/place-cursor.ts";
import { cellInRow } from "../state.ts";

type Direction = "above" | "below";

const DIRECTIONS: Readonly<Record<string, Direction>> = { ArrowUp: "above", ArrowDown: "below" };

/** Where the text cursor is in the window. In an empty line it has no box of its own, and the line stands for it. */
function cursorBox(): DOMRect | undefined {
	const selection = document.getSelection();
	const node = selection?.focusNode;
	if (!selection || !node) return undefined;
	const range = document.createRange();
	range.setStart(node, selection.focusOffset);
	const [box] = range.getClientRects();
	const holder = node instanceof Element ? node : node.parentElement;
	return box ?? (holder?.closest("p") ?? holder ?? undefined)?.getBoundingClientRect();
}

/** Whether the text cursor at `cursor` is on the first line of a text, or on its last. */
function isOnEdgeLine(text: Element, cursor: DOMRect, direction: Direction): boolean {
	const lines = [...text.querySelectorAll("p")].map((line) => line.getBoundingClientRect());
	const room =
		direction === "above"
			? cursor.top - (lines[0]?.top ?? 0)
			: (lines.at(-1)?.bottom ?? 0) - cursor.bottom;
	return room < cursor.height / 2;
}

function editedElement(region: HTMLElement | undefined): HTMLElement | undefined {
	return region?.querySelector<HTMLElement>("[data-cell] [contenteditable='true']") ?? undefined;
}

/** Puts the text cursor in the row above or below, across from where it is. Gives whether there is such a row. */
function moveToRow(session: Session, region: HTMLElement, direction: Direction): boolean {
	const [text, cursor] = [editedElement(region), cursorBox()];
	const name = editedTable()?.object.name;
	if (text === undefined || cursor === undefined || name === undefined) return false;
	if (!isOnEdgeLine(text, cursor, direction)) return false;
	const cell = cellInRow(direction);
	if (cell === undefined) return false;
	runCommand(session, "text.edit", { object: name, cell });
	const lines = editedElement(region)?.querySelectorAll("p") ?? [];
	const line = [...lines].at(direction === "above" ? -1 : 0)?.getBoundingClientRect();
	const half = cursor.height / 2;
	if (line === undefined) return true;
	const y = direction === "above" ? line.bottom - half : line.top + half;
	placeCursor({ x: cursor.left, y });
	return true;
}

/** Has Up and Down Arrow on the first and last line of a cell's text go to the row above or below. The browser moves the text cursor between the lines of a cell. */
export function CellKeys(props: { session: Session; region: HTMLElement | undefined }) {
	const press = (event: KeyboardEvent) => {
		const direction = DIRECTIONS[event.key];
		const isTaken = event.defaultPrevented || event.isComposing;
		const isHeld = event.shiftKey || event.ctrlKey || event.altKey || event.metaKey;
		if (direction === undefined || isTaken || isHeld || props.region === undefined) return;
		if (moveToRow(props.session, props.region, direction)) event.preventDefault();
	};
	listen(() => props.region, "keydown", press);
	return null;
}
