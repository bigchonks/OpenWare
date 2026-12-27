import { createEffect, createUniqueId, type JSX, untrack } from "solid-js";
import { DialogButtons } from "./dialog-buttons.tsx";
import "./setting-dialog.css";

/** A dialog that another one opens for a setting of its own: OK hands it on, and Cancel and Escape leave it. */
export function SettingDialog(props: {
	open: boolean;
	title: string;
	isWide?: boolean;
	/** What its buttons read in place of OK and Cancel, for one that asks a question. */
	acceptLabel?: string;
	cancelLabel?: string;
	/** Runs as it opens, to fill it in, and gets the dialog once it shows. */
	onOpen: (dialog: HTMLDialogElement) => void;
	onAccept: () => void;
	onClose: () => void;
	children: JSX.Element;
}) {
	const id = createUniqueId();
	let dialog: HTMLDialogElement | undefined;
	createEffect(() => {
		if (dialog === undefined) return;
		if (!props.open) {
			dialog.close();
			return;
		}
		dialog.showModal();
		const shown = dialog;
		untrack(() => props.onOpen(shown));
	});
	const accept = () => {
		props.onAccept();
		props.onClose();
	};
	return (
		<dialog
			ref={dialog}
			class="setting-dialog"
			classList={{ "setting-dialog--wide": props.isWide }}
			aria-labelledby={id}
			onCancel={() => props.onClose()}
		>
			<div class="setting-dialog__form">
				<h2 id={id}>{props.title}</h2>
				{props.children}
				<DialogButtons
					acceptLabel={props.acceptLabel}
					cancelLabel={props.cancelLabel}
					onAccept={accept}
					onCancel={() => props.onClose()}
				/>
			</div>
		</dialog>
	);
}
