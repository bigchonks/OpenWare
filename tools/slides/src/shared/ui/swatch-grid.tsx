import { createSignal, For } from "solid-js";
import "./swatch-grid.css";

/** A colour a person can pick, named `label`. */
export interface Swatch {
	readonly label: string;
	/** As #RRGGBB. */
	readonly hex: string;
	readonly disabled?: boolean;
	run(): void;
}

interface Cell {
	readonly row: number;
	readonly column: number;
}

/** The cell an arrow key goes to from another, or undefined where the grid ends or for another key. Rows of other lengths lie centred. */
function cellAfter(lengths: readonly number[], { row, column }: Cell, key: string) {
	const steps: Readonly<Record<string, readonly [number, number]>> = {
		ArrowUp: [-1, 0],
		ArrowDown: [1, 0],
		ArrowLeft: [0, -1],
		ArrowRight: [0, 1],
	};
	const [down, across] = steps[key] ?? [0, 0];
	const [length, here] = [lengths[row + down], lengths[row]];
	if (length === undefined || here === undefined || (down === 0 && across === 0)) return undefined;
	const lined = Math.floor(column + (length - here) / 2);
	const next = down === 0 ? column + across : Math.min(length - 1, Math.max(0, lined));
	return next < 0 || next >= length ? undefined : { row: row + down, column: next };
}

/**
 * Colours to pick one of, in rows that the arrow keys move through. In a menu, with `isMenu`, they
 * are items of it, and the keys that leave the grid are the menu's to answer.
 */
export function SwatchGrid(props: {
	label: string;
	rows: readonly (readonly Swatch[])[];
	isMenu?: boolean;
	onChoose: (swatch: Swatch) => void;
}) {
	const [current, setCurrent] = createSignal<Cell>({ row: 0, column: 0 });
	let grid: HTMLFieldSetElement | undefined;
	const isCurrent = (row: number, column: number) =>
		!props.isMenu && current().row === row && current().column === column;
	const move = (event: KeyboardEvent) => {
		const lengths = props.rows.map((row) => row.length);
		const next = cellAfter(lengths, current(), event.key);
		if (next === undefined) return;
		event.preventDefault();
		event.stopPropagation();
		const target = grid?.children[next.row]?.children[next.column];
		if (target instanceof HTMLElement) target.focus();
	};
	return (
		<fieldset ref={grid} class="swatch-grid" aria-label={props.label} onKeyDown={move}>
			<For each={props.rows}>
				{(row, rowIndex) => (
					<div class="swatch-grid__row" role="none">
						<For each={row}>
							{(swatch, column) => (
								<button
									type="button"
									role={props.isMenu ? "menuitem" : undefined}
									class="swatch-grid__swatch"
									style={{ "background-color": swatch.hex }}
									aria-label={swatch.label}
									title={swatch.label}
									disabled={swatch.disabled}
									tabindex={isCurrent(rowIndex(), column()) ? 0 : -1}
									onFocus={() => setCurrent({ row: rowIndex(), column: column() })}
									onClick={() => props.onChoose(swatch)}
								/>
							)}
						</For>
					</div>
				)}
			</For>
		</fieldset>
	);
}
