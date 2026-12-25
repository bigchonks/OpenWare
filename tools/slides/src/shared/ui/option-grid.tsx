import { For, type JSX } from "solid-js";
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

/** Things to choose one of, in rows of `columns`, which the arrow keys go through. */
export function OptionGrid(props: {
	label: string;
	options: readonly GridOption[];
	/** The id of the chosen option, or anything else for none. */
	selected: string;
	columns: number;
	/** Whether each option shows its name below its sample. */
	showsLabels?: boolean;
	onSelect: (option: GridOption) => void;
}) {
	let list: HTMLDivElement | undefined;
	const chosen = () => props.options.findIndex((option) => option.id === props.selected);
	const press = (event: KeyboardEvent) => {
		const step = stepOf(event.key, props.columns);
		if (step === undefined) return;
		event.preventDefault();
		const at = Math.max(0, chosen()) + step;
		const next = props.options[at];
		if (next === undefined) return;
		props.onSelect(next);
		list?.querySelectorAll<HTMLElement>("[role='option']")[at]?.focus();
	};
	return (
		<div
			ref={list}
			class="option-grid"
			classList={{ "option-grid--labelled": props.showsLabels ?? false }}
			role="listbox"
			tabindex="-1"
			aria-label={props.label}
			style={{ "--columns": String(props.columns) }}
			onKeyDown={press}
		>
			<For each={props.options}>
				{(option, index) => (
					// The sample and name lie over the option, not in it, as the texts a sample draws are no part of the option's name.
					<div class="option-grid__cell" role="none">
						<div
							role="option"
							class="option-grid__option"
							aria-label={option.label}
							aria-selected={option.id === props.selected}
							tabIndex={index() === Math.max(0, chosen()) ? 0 : -1}
							onClick={() => props.onSelect(option)}
							onKeyDown={(event) => {
								if (event.key !== " ") return;
								event.preventDefault();
								props.onSelect(option);
							}}
						/>
						<span class="option-grid__sample" aria-hidden="true">
							{typeof option.sample === "string" ? option.sample : option.sample()}
						</span>
						{props.showsLabels && (
							<span class="option-grid__label" aria-hidden="true">
								{option.label}
							</span>
						)}
					</div>
				)}
			</For>
		</div>
	);
}
