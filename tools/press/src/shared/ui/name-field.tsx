import { t } from "../../text.ts";

/** The box for the name of something that a dialog makes, such as a style. */
export function NameField(props: { name: string; onType: (name: string) => void }) {
	return (
		<label class="field">
			{t("edit-styles.name")}
			<input
				type="text"
				autocomplete="off"
				spellcheck={false}
				value={props.name}
				onFocus={(event) => event.currentTarget.select()}
				onInput={(event) => props.onType(event.currentTarget.value)}
			/>
		</label>
	);
}
