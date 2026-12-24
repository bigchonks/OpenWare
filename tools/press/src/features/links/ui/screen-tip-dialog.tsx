import { createEffect, createSignal, createUniqueId, untrack } from "solid-js";
import { DialogButtons } from "../../../shared/ui/dialog-buttons.tsx";
import { t } from "../../../text.ts";
import "./screen-tip-dialog.css";

/** Asks for the text shown while the pointer is over a link. */
export function ScreenTipDialog(props: {
	open: boolean;
	screenTip: string;
	onAccept: (screenTip: string) => void;
	onClose: () => void;
}) {
	const [text, setText] = createSignal("");
	const id = createUniqueId();
	let dialog: HTMLDialogElement | undefined;
	let input: HTMLInputElement | undefined;
	createEffect(() => {
		if (!props.open) {
			dialog?.close();
			return;
		}
		setText(untrack(() => props.screenTip));
		dialog?.showModal();
		input?.select();
	});
	const accept = () => {
		props.onAccept(text());
		props.onClose();
	};
	const onKeyDown = (event: KeyboardEvent) => {
		if (event.key !== "Enter" || event.isComposing) return;
		// The button that opened the dialog gets the focus back, and would take the key as a click.
		event.preventDefault();
		accept();
	};
	return (
		<dialog
			ref={dialog}
			class="screen-tip-dialog"
			aria-labelledby={`${id}-title`}
			onCancel={() => props.onClose()}
		>
			<div class="screen-tip-dialog__form">
				<h2 id={`${id}-title`}>{t("links.set-screen-tip")}</h2>
				<label class="field">
					{t("links.screen-tip-text")}
					<input
						ref={input}
						type="text"
						autocomplete="off"
						value={text()}
						onInput={(event) => setText(event.currentTarget.value)}
						onKeyDown={onKeyDown}
					/>
				</label>
				<DialogButtons onAccept={accept} onCancel={() => props.onClose()} />
			</div>
		</dialog>
	);
}
