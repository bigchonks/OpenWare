import { For } from "solid-js";
import { t } from "../../../text.ts";
import "./number-format-field.css";

/** The number and the text around it. %1 stands for the number, on grey: a copy of the text below the box draws that. */
export function NumberFormatField(props: { format: string; onType: (format: string) => void }) {
	let copy: HTMLSpanElement | undefined;
	const parts = () => props.format.split(/(%1)/);
	const follow = (input: HTMLInputElement) => {
		if (copy !== undefined) copy.scrollLeft = input.scrollLeft;
	};
	return (
		<label class="field">
			{t("numbering.format")}
			<span class="number-format-field">
				<span ref={copy} class="number-format-field__copy" aria-hidden="true">
					<For each={parts()}>
						{(part) => (
							<span classList={{ "number-format-field__number": part === "%1" }}>{part}</span>
						)}
					</For>
				</span>
				<input
					type="text"
					class="number-format-field__box"
					autocomplete="off"
					spellcheck={false}
					value={props.format}
					onInput={(event) => {
						props.onType(event.currentTarget.value);
						follow(event.currentTarget);
					}}
					onScroll={(event) => follow(event.currentTarget)}
				/>
			</span>
		</label>
	);
}
