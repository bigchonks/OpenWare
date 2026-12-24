import { createSignal, For, onMount } from "solid-js";
import { t } from "../../../text.ts";
import "./undo-list.css";

/** The place in the list that a key goes to from `at`, or undefined for a key that is not the list's. */
function placeAfter(at: number, count: number, key: string): number | undefined {
	const places: Readonly<Record<string, number>> = {
		ArrowDown: Math.min(at + 1, count - 1),
		ArrowUp: Math.max(at - 1, 0),
		Home: 0,
		End: count - 1,
	};
	return places[key];
}

/** The changes that can be undone, the newest first. One picked out is undone with all above it, so those are marked too. */
export function UndoList(props: {
	id: string;
	/** The names of the changes. */
	changes: readonly string[];
	/** Takes the place of the chosen change, counting from 1. */
	onChoose: (step: number) => void;
}) {
	const [picked, setPicked] = createSignal(0);
	let list: HTMLDivElement | undefined;
	const pick = (index: number) => {
		setPicked(index);
		const option = list?.children[index];
		if (option instanceof HTMLElement) option.focus();
	};
	const press = (event: KeyboardEvent) => {
		const next = placeAfter(picked(), props.changes.length, event.key);
		if (next === undefined) return;
		event.preventDefault();
		pick(next);
	};
	onMount(() => pick(0));
	return (
		<div
			ref={list}
			id={props.id}
			class="menu__list undo-list"
			role="listbox"
			tabindex="-1"
			aria-label={t("undo.list")}
			aria-multiselectable="true"
			onKeyDown={press}
		>
			<For each={props.changes}>
				{(name, index) => (
					<button
						type="button"
						role="option"
						class="undo-list__change"
						tabindex="-1"
						aria-selected={index() <= picked()}
						onPointerMove={() => setPicked(index())}
						onClick={() => props.onChoose(index() + 1)}
					>
						{name}
					</button>
				)}
			</For>
		</div>
	);
}
