import { formatTime } from "../../../shared/format-time.ts";
import { translate } from "../../../text.ts";
import { parseTime } from "../logic/parse-time.ts";
import "./time-field.css";

/** A textbox showing a time as hh:mm:ss.mmm, labelled `label` and named `name` in English; Enter sets the time typed, as hh:mm:ss.mmm or in seconds. */
export function TimeField(props: {
	label: string;
	name: string;
	seconds: number;
	onCommit: (seconds: number) => void;
}) {
	const show = (input: HTMLInputElement) => {
		input.value = formatTime(props.seconds);
	};
	const commit = (input: HTMLInputElement) => {
		const seconds = parseTime(input.value);
		if (seconds !== undefined) props.onCommit(seconds);
		show(input);
	};
	return (
		<label class="time-field">
			{translate(props.label)}
			<input
				class="time-field__input"
				aria-label={translate(props.name)}
				value={formatTime(props.seconds)}
				spellcheck={false}
				onKeyDown={(event) => {
					if (event.key === "Enter") commit(event.currentTarget);
					if (event.key === "Escape") show(event.currentTarget);
				}}
				onChange={(event) => commit(event.currentTarget)}
			/>
		</label>
	);
}
