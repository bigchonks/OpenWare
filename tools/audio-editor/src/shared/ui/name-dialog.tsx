import { createUniqueId, onMount } from "solid-js";
import { t } from "../../text.ts";
import "./name-dialog.css";

/**
 * A prompt for a name, such as Set Track Name: a dialog titled `title` with one textbox named
 * `label`. OK, or the button named `ok`, or Enter passes the typed name on, or `value` when the
 * box is left empty; Cancel or Escape closes it without one.
 */
export function NameDialog(props: {
	title: string;
	label: string;
	value: string;
	ok?: string;
	onOk: (name: string) => void;
	onClose: () => void;
}) {
	const heading = createUniqueId();
	let dialog!: HTMLDialogElement;
	let field!: HTMLInputElement;
	onMount(() => dialog.showModal());
	const ok = () => {
		props.onOk(field.value.trim() || props.value);
		props.onClose();
	};
	return (
		<dialog ref={dialog} aria-labelledby={heading} onClose={() => props.onClose()}>
			<div class="name-dialog">
				<h2 id={heading}>{props.title}</h2>
				<label class="name-dialog__field">
					{props.label}
					<input
						ref={field}
						type="text"
						value={props.value}
						onKeyDown={(event) => event.key === "Enter" && ok()}
					/>
				</label>
				<div class="name-dialog__actions">
					<button type="button" onClick={() => dialog.close()}>
						{t("Cancel")}
					</button>
					<button type="button" class="primary" onClick={ok}>
						{props.ok ?? t("OK")}
					</button>
				</div>
			</div>
		</dialog>
	);
}
