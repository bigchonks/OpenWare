import { createEffect, createUniqueId, type JSX, Show, untrack } from "solid-js";
import { problem } from "../../model/document.ts";
import { DialogButtons } from "./dialog-buttons.tsx";
import "./define-dialog.css";

/** A dialog for a command's settings, such as a bullet, a number format or the zoom. It shows the problem with its settings itself, and OK leaves it open on one. */
export function DefineDialog(props: {
	open: boolean;
	title: string;
	isWide?: boolean;
	/** What the button that accepts it reads in place of OK. */
	acceptLabel?: string;
	/** What the button that leaves it reads in place of Cancel, for one whose changes apply at once. */
	cancelLabel?: string;
	/** Whether what it was accepted for is still going on. */
	isBusy?: boolean;
	/** Whether it lacks what accepting it needs. */
	isIncomplete?: boolean;
	/** The buttons after the one that accepts it. */
	others?: JSX.Element;
	/** Runs as it opens, to fill it in. */
	onOpen: () => void;
	onAccept: () => void;
	onClose: () => void;
	/** The dialogs that its buttons open. */
	nested?: JSX.Element;
	children: JSX.Element;
}) {
	const id = createUniqueId();
	let dialog: HTMLDialogElement | undefined;
	createEffect(() => {
		if (!props.open) {
			dialog?.close();
			return;
		}
		untrack(() => props.onOpen());
		dialog?.showModal();
	});
	const onKeyDown = (event: KeyboardEvent) => {
		if (event.key !== "Enter" || !(event.target instanceof HTMLInputElement)) return;
		event.preventDefault();
		if (!event.isComposing) props.onAccept();
	};
	return (
		<dialog
			ref={dialog}
			class="define-dialog"
			classList={{ "define-dialog--wide": props.isWide }}
			aria-labelledby={id}
			onCancel={() => props.onClose()}
		>
			<Show when={props.open}>
				<div class="define-dialog__form" role="none" onKeyDown={onKeyDown}>
					<h2 id={id}>{props.title}</h2>
					<Show when={problem()}>
						{(message) => (
							<p role="alert" class="notice notice--danger">
								{message()}
							</p>
						)}
					</Show>
					{props.children}
					<DialogButtons
						acceptLabel={props.acceptLabel}
						cancelLabel={props.cancelLabel}
						isIncomplete={props.isBusy || props.isIncomplete}
						others={props.others}
						onAccept={() => props.onAccept()}
						onCancel={() => props.onClose()}
					/>
				</div>
				{props.nested}
			</Show>
		</dialog>
	);
}
