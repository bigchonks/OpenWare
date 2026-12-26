import { createUniqueId, For } from "solid-js";

/** A text box that lists texts to choose from as the user types, and does something on Enter. */
export function SuggestBox(props: {
	label: string;
	value: string;
	suggestions: readonly string[];
	/** Takes the box once it is made. */
	onReady?: (input: HTMLInputElement) => void;
	onFocus?: () => void;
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
					onFocus={() => props.onFocus?.()}
					onInput={(event) => props.onType(event.currentTarget.value)}
					onKeyDown={onKeyDown}
				/>
			</label>
			<datalist id={id}>
				<For each={props.suggestions}>{(text) => <option value={text} />}</For>
			</datalist>
		</>
	);
}
