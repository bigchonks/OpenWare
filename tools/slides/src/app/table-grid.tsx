import { createSignal, For } from "solid-js";
import { cellAfter } from "../shared/cell-after.ts";
import { t } from "../text.ts";
import "./table-grid.css";

/** The size of the largest table that the grid inserts. */
const COLUMNS = 10;
const ROWS = 8;

const PLACES = Array.from({ length: ROWS * COLUMNS }, (_, index) => ({
	row: Math.floor(index / COLUMNS),
	column: index % COLUMNS,
}));
const ROW_LENGTHS: readonly number[] = Array(ROWS).fill(COLUMNS);

interface TableSize {
	readonly label: string;
	readonly columns: number;
	readonly rows: number;
}

/** The size of the table that reaches from the first cell of the grid to another. */
function sizeTo({ row, column }: { row: number; column: number }): TableSize {
	const size = { columns: column + 1, rows: row + 1 };
	return { ...size, label: t("table.size", size) };
}

/** The sizes of table to insert, as the items of a menu in a grid that the arrow keys move through. The cells of the table under the pointer or with the focus are highlighted. */
export function TableGrid(props: { onChoose: (size: TableSize) => void }) {
	const [last, setLast] = createSignal({ row: 0, column: 0 });
	let grid: HTMLDivElement | undefined;
	const move = (event: KeyboardEvent) => {
		const next = cellAfter(ROW_LENGTHS, last(), event.key);
		if (next === undefined) return;
		event.preventDefault();
		event.stopPropagation();
		const target = grid?.children[next.row * COLUMNS + next.column];
		if (target instanceof HTMLElement) target.focus();
	};
	return (
		<div class="table-grid" role="none">
			<p class="table-grid__size" aria-hidden="true">
				{sizeTo(last()).label}
			</p>
			<div
				ref={grid}
				class="table-grid__cells"
				role="none"
				style={{ "--columns": COLUMNS }}
				onKeyDown={move}
			>
				<For each={PLACES}>
					{(place) => (
						<button
							type="button"
							role="menuitem"
							tabindex="-1"
							class="table-grid__cell"
							classList={{
								"table-grid__cell--inserted":
									place.row <= last().row && place.column <= last().column,
							}}
							aria-label={sizeTo(place).label}
							onFocus={() => setLast(place)}
							onPointerEnter={() => setLast(place)}
							onClick={() => props.onChoose(sizeTo(place))}
						/>
					)}
				</For>
			</div>
		</div>
	);
}
