import { createSignal, For, type JSX } from "solid-js";
import { cellAfter } from "../cell-after.ts";
import "./swatch-grid.css";

/** A colour a person can pick, named `label`. */
export interface Swatch {
	readonly label: string;
	/** As #RRGGBB. */
	readonly hex: string;
	readonly disabled?: boolean;
	/** For a swatch among those that show which one is chosen, whether it is this one. */
	readonly checked?: boolean;
	/** Draws what lies on the colour, such as a shape in a style. */
	picture?(): JSX.Element;
	run(): void;
}

/** What a swatch is to assistive technologies: one of several choices also tells whether it is chosen. */
function swatchRole({ checked }: Swatch, isMenu: boolean) {
	if (!isMenu) return { "aria-pressed": checked } as const;
	if (checked === undefined) return { role: "menuitem" } as const;
	return { role: "menuitemradio", "aria-checked": checked } as const;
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
	const [current, setCurrent] = createSignal({ row: 0, column: 0 });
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
									{...swatchRole(swatch, props.isMenu ?? false)}
									class="swatch-grid__swatch"
									classList={{ "swatch-grid__swatch--pictured": swatch.picture !== undefined }}
									style={{ "background-color": swatch.hex }}
									aria-label={swatch.label}
									title={swatch.label}
									disabled={swatch.disabled}
									tabindex={isCurrent(rowIndex(), column()) ? 0 : -1}
									onFocus={() => setCurrent({ row: rowIndex(), column: column() })}
									onClick={() => props.onChoose(swatch)}
								>
									{swatch.picture?.()}
								</button>
							)}
						</For>
					</div>
				)}
			</For>
		</fieldset>
	);
}
