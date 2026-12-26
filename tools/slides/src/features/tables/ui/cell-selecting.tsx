import { onCleanup } from "solid-js";
import { isDraggingCells, setDraggingCells } from "../../../model/cell-drag.ts";
import { listen } from "../../../model/listen.ts";
import { selectedCells } from "../../../model/object-selection.ts";
import { runCommand, type Session } from "../../../model/session.ts";
import { cellPlaceAt } from "../../../shared/cell-place-at.ts";
import { objectNamesAt } from "../../../shared/object-names-at.ts";
import { placeCursor } from "../../../shared/place-cursor.ts";

type CellPlace = NonNullable<ReturnType<typeof cellPlaceAt>>;

/** A cell of a table on the slide. */
interface CellOnSlide {
	readonly table: string;
	readonly place: CellPlace;
}

function cellUnder(target: EventTarget | null): CellOnSlide | undefined {
	if (!(target instanceof Element)) return undefined;
	const [[table], place] = [objectNamesAt(target), cellPlaceAt(target)];
	return table === undefined || place === undefined ? undefined : { table, place };
}

function isSamePlace([row, column]: CellPlace, [otherRow, otherColumn]: CellPlace): boolean {
	return row === otherRow && column === otherColumn;
}

function selectBlock(session: Session, { table, place }: CellOnSlide, to: CellPlace): void {
	const [[row, column], [toRow, toColumn]] = [place, to];
	runCommand(session, "table.select-cells", { table, row, column, toRow, toColumn });
}

/** Puts the text cursor where a cell was clicked, which leaves that cell alone of those selected. */
function editCell(session: Session, { table, place }: CellOnSlide, event: MouseEvent): void {
	runCommand(session, "text.edit", { object: table, cell: place });
	placeCursor({ x: event.clientX, y: event.clientY });
}

/** Keeps the selected cells for the menu that a right-click on one of them opens. The browser would move the text cursor there, which leaves that cell alone selected. */
function keepForMenu(event: MouseEvent): void {
	const place = cellUnder(event.target)?.place;
	if (event.button !== 2 || place === undefined) return;
	const isSelected = selectedCells().some(({ row, column }) => isSamePlace([row, column], place));
	if (isSelected) event.preventDefault();
}

/** Selects the cells of a table that a drag in `region`, the slide editor, goes across. */
export function CellSelecting(props: { session: Session; region: HTMLElement | undefined }) {
	let from: CellOnSlide | undefined;
	let to: CellPlace | undefined;
	const press = (event: MouseEvent) => {
		const isPlain = event.button === 0 && !event.shiftKey && !event.ctrlKey && !event.metaKey;
		from = isPlain ? cellUnder(event.target) : undefined;
		to = from?.place;
	};
	const follow = ({ target }: MouseEvent) => {
		const over = cellUnder(target);
		if (from === undefined || to === undefined || over?.table !== from.table) return;
		if (isSamePlace(over.place, to)) return;
		to = over.place;
		setDraggingCells(true);
		selectBlock(props.session, from, to);
	};
	const release = (event: MouseEvent) => {
		const start = from;
		from = undefined;
		if (start === undefined || to === undefined) return;
		// Once more, as the browser may have selected other text since.
		if (isDraggingCells()) selectBlock(props.session, start, to);
		else if (selectedCells().length > 0) editCell(props.session, start, event);
		setDraggingCells(false);
	};
	listen(() => props.region, "mousedown", keepForMenu);
	listen(() => props.region, "mousedown", press);
	listen(() => document, "mousemove", follow);
	listen(() => document, "mouseup", release);
	onCleanup(() => setDraggingCells(false));
	return null;
}
