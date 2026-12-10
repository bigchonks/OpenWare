import { createUniqueId, For } from "solid-js";
import "./option-list.css";

/** Where each key moves the choice in a list: Up and Down by one, Home and End to its ends. */
const MOVES: Record<string, (at: number, last: number) => number> = {
	ArrowUp: (at) => at - 1,
	ArrowDown: (at) => at + 1,
	Home: () => 0,
	End: (_, last) => last,
};

/**
 * A listbox named `label` of `options`, the one at `chosen` selected and in the tab order. A click,
 * the Up and Down arrows, Home or End choose another, which takes the focus.
 */
export function OptionList(props: {
	label: string;
	options: readonly string[];
	chosen: number;
	onChoose: (index: number) => void;
}) {
	const id = createUniqueId();
	const last = () => props.options.length - 1;
	const onKeyDown = (event: KeyboardEvent) => {
		const move = MOVES[event.key];
		if (move === undefined || last() < 0) return;
		event.preventDefault();
		const next = Math.min(last(), Math.max(0, move(props.chosen, last())));
		props.onChoose(next);
		document.getElementById(`${id}-${next}`)?.focus();
	};
	const focusable = (index: number) => index === Math.max(0, Math.min(props.chosen, last()));
	return (
		<div role="listbox" aria-label={props.label} class="option-list" onKeyDown={onKeyDown}>
			<For each={props.options}>
				{(option, index) => (
					<button
						type="button"
						role="option"
						id={`${id}-${index()}`}
						aria-selected={index() === props.chosen}
						tabindex={focusable(index()) ? 0 : -1}
						onClick={() => props.onChoose(index())}
					>
						{option}
					</button>
				)}
			</For>
		</div>
	);
}
