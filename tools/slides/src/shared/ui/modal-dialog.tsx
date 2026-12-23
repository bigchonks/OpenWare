import { createEffect, createUniqueId, type JSX, Show } from "solid-js";
import "./modal-dialog.css";

/**
 * A dialog named by its heading, which keeps the focus while it is open. The focus starts at the
 * first element that `firstField` selects, and `onClosed` puts it back where it was.
 */
export function ModalDialog(props: {
	title: string;
	class: string;
	isOpen: boolean;
	firstField: string;
	onCancel: () => void;
	onClosed?: () => void;
	children: JSX.Element;
}) {
	const id = createUniqueId();
	let dialog: HTMLDialogElement | undefined;
	createEffect(() => {
		if (!props.isOpen) {
			dialog?.close();
			return;
		}
		dialog?.showModal();
		dialog?.querySelector<HTMLElement>(props.firstField)?.focus();
	});
	return (
		<dialog
			ref={dialog}
			class={`modal-dialog ${props.class}`}
			aria-labelledby={id}
			onCancel={() => props.onCancel()}
			onClose={() => props.onClosed?.()}
		>
			<h2 id={id}>{props.title}</h2>
			<Show when={props.isOpen}>{props.children}</Show>
		</dialog>
	);
}
