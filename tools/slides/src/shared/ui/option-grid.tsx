import { createEffect, createMemo, createSignal, For, type JSX, on, Show } from "solid-js";
import "./option-grid.css";

/** One of several things to choose, named `label` and shown as `sample`. */
export interface GridOption {
	readonly id: string;
	readonly label: string;
	readonly sample: string | (() => JSX.Element);
}

/** How many options a key goes on by, or undefined for a key that is not the grid's. */
function stepOf(key: string, columns: number): number | undefined {
	const steps: Readonly<Record<string, number>> = {
		ArrowLeft: -1,
		ArrowRight: 1,
		ArrowUp: -columns,
		ArrowDown: columns,
	};
	return steps[key];
}

/** What a grid that draws only some of its rows goes by. */
interface GridRows {
	/** How many options there are. */
	readonly count: number;
	readonly columns: number;
	/** How many rows show at a time, or undefined for a grid that draws them all. */
	readonly visible: number | undefined;
}

/** Follows which options of a grid are drawn: with thousands of them, those in the rows that show and as many rows before and after. */
function createDrawnRows(rows: () => GridRows, list: () => HTMLElement | undefined) {
	const [top, setTop] = createSignal(0);
	/** How far apart the rows start, in pixels, or 0 before the grid shows. */
	const pitch = () => {
		const { count, columns } = rows();
		return (list()?.scrollHeight ?? 0) / Math.max(1, Math.ceil(count / columns));
	};
	const follow = () => setTop(Math.floor((list()?.scrollTop ?? 0) / (pitch() || 1)));
	const start = createMemo(() => {
		const { columns, visible } = rows();
		return visible === undefined ? 0 : Math.max(0, top() - visible) * columns;
	});
	const end = () => {
		const { count, columns, visible } = rows();
		return visible === undefined ? count : (top() + 2 * visible) * columns;
	};
	/** Scrolls to an option that is out of view: by a row to the next one, and else so that its row comes first. */
	const reveal = (at: number): void => {
		const grid = list();
		if (grid === undefined || rows().visible === undefined) return;
		const from = Math.floor(at / rows().columns) * pitch();
		const beyond = from + pitch() - grid.scrollTop - grid.clientHeight;
		if (from < grid.scrollTop || beyond > pitch()) grid.scrollTop = from;
		else if (beyond > 0) grid.scrollTop += beyond;
		follow();
	};
	return { start, end, follow, reveal };
}

/** One option of a grid. */
function OptionCell(props: {
	option: GridOption;
	/** Its index among the grid's options, and how many those are. */
	at: number;
	count: number;
	place: JSX.CSSProperties | undefined;
	isSelected: boolean;
	isInTabOrder: boolean;
	showsLabel: boolean;
	onSelect: () => void;
	onAccept: () => void;
}) {
	const press = (event: KeyboardEvent) => {
		if (event.key !== " ") return;
		event.preventDefault();
		props.onSelect();
	};
	const sample = () => {
		const { sample: shown } = props.option;
		return typeof shown === "string" ? shown : shown();
	};
	// The sample and name lie over the option, not in it, as the texts a sample draws are no part of the option's name.
	return (
		<div class="option-grid__cell" role="none" style={props.place}>
			<div
				role="option"
				class="option-grid__option"
				aria-label={props.option.label}
				aria-selected={props.isSelected}
				aria-setsize={props.count}
				aria-posinset={props.at + 1}
				tabIndex={props.isInTabOrder ? 0 : -1}
				onClick={() => props.onSelect()}
				onDblClick={() => props.onAccept()}
				onKeyDown={press}
			/>
			<span class="option-grid__sample" aria-hidden="true">
				{sample()}
			</span>
			<Show when={props.showsLabel}>
				<span class="option-grid__label" aria-hidden="true">
					{props.option.label}
				</span>
			</Show>
		</div>
	);
}

interface GridProps {
	label: string;
	options: readonly GridOption[];
	/** The id of the chosen option, or anything else for none. */
	selected: string;
	columns: number;
	/** Whether each option shows its name below its sample. */
	showsLabels?: boolean;
	/** How many rows show at a time, for a grid of so many options that it draws only those near them. */
	visibleRows?: number | undefined;
	onSelect: (option: GridOption) => void;
	/** Takes the chosen option, on a double-click. */
	onAccept?: () => void;
}

/** Follows which of a grid's options is chosen, and draws and shows it. */
function createOptions(props: GridProps, list: () => HTMLElement | undefined) {
	const chosen = createMemo(() => props.options.findIndex(({ id }) => id === props.selected));
	const rows = () => ({
		count: props.options.length,
		columns: props.columns,
		visible: props.visibleRows,
	});
	const drawn = createDrawnRows(rows, list);
	const shown = createMemo(() => props.options.slice(drawn.start(), drawn.end()));
	createEffect(on([() => props.options, chosen], () => drawn.reveal(Math.max(0, chosen()))));
	/** The option that Tab goes to: the chosen one, or the first drawn where that is not. */
	const inTabOrder = () => {
		const isDrawn = chosen() >= drawn.start() && chosen() < drawn.end();
		return isDrawn ? chosen() : drawn.start();
	};
	return { chosen, shown, inTabOrder, start: drawn.start, follow: drawn.follow };
}

/** The place in the grid of the option at an index, for a grid that draws only some. */
function placeOf(at: number, columns: number): JSX.CSSProperties {
	return {
		"grid-row": String(Math.floor(at / columns) + 1),
		"grid-column": String((at % columns) + 1),
	};
}

/** Things to choose one of, in rows of `columns`, which the arrow keys go through. */
export function OptionGrid(props: GridProps) {
	let list: HTMLDivElement | undefined;
	const options = createOptions(props, () => list);
	const isLong = () => props.visibleRows !== undefined;
	const press = (event: KeyboardEvent) => {
		const step = stepOf(event.key, props.columns);
		if (step === undefined) return;
		event.preventDefault();
		const at = Math.max(0, options.chosen()) + step;
		const next = props.options[at];
		if (next === undefined) return;
		props.onSelect(next);
		list?.querySelectorAll<HTMLElement>("[role='option']")[at - options.start()]?.focus();
	};
	return (
		<div
			ref={list}
			class="option-grid"
			classList={{
				"option-grid--labelled": props.showsLabels ?? false,
				"option-grid--long": isLong(),
			}}
			role="listbox"
			tabindex="-1"
			aria-label={props.label}
			style={{
				"--columns": String(props.columns),
				"--rows": String(Math.max(1, Math.ceil(props.options.length / props.columns))),
				"--visible-rows": props.visibleRows?.toString(),
			}}
			onKeyDown={press}
			onScroll={options.follow}
		>
			<For each={options.shown()}>
				{(option, index) => {
					const at = () => options.start() + index();
					return (
						<OptionCell
							option={option}
							at={at()}
							count={props.options.length}
							place={isLong() ? placeOf(at(), props.columns) : undefined}
							isSelected={option.id === props.selected}
							isInTabOrder={at() === options.inTabOrder()}
							showsLabel={props.showsLabels ?? false}
							onSelect={() => props.onSelect(option)}
							onAccept={() => props.onAccept?.()}
						/>
					);
				}}
			</For>
		</div>
	);
}
