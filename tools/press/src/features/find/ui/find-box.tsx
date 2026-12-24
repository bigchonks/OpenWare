import { createUniqueId, For } from "solid-js";

/** A box of the Find and Replace dialog, which lists what was typed in it before. */
export function FindBox(props: {
	label: string;
	value: string;
	earlier: readonly string[];
	/** Takes the box once it is made. */
	onReady?: (input: HTMLInputElement) => void;
	onType: (text: string) => void;
	onEnter: () => void;
}) {
	const id = createUniqueId();
	const onKeyDown = (event: KeyboardEvent) => {
		if (event.key !== "Enter" || event.isComposing) return;
		event.preventDefault();
		props.onEnter();
	};
	return (
		<>
			<label class="field">
				{props.label}
				<input
					ref={(input) => props.onReady?.(input)}
					type="text"
					list={id}
					autocomplete="off"
					spellcheck={false}
					value={props.value}
					onInput={(event) => props.onType(event.currentTarget.value)}
					onKeyDown={onKeyDown}
				/>
			</label>
			<datalist id={id}>
				<For each={props.earlier}>{(text) => <option value={text} />}</For>
			</datalist>
		</>
	);
}
