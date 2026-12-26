/** A labelled box for one line of text. */
export function LinkTextField(props: {
	label: string;
	value: string;
	disabled?: boolean;
	onType: (typed: string) => void;
}) {
	return (
		<label class="field">
			{props.label}
			<input
				type="text"
				autocomplete="off"
				spellcheck={false}
				disabled={props.disabled}
				value={props.value}
				onInput={(event) => props.onType(event.currentTarget.value)}
			/>
		</label>
	);
}
