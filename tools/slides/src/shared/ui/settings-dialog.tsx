import type { JSX } from "solid-js";
import type { commandDialog } from "../../model/command-dialog.ts";
import { ModalDialog } from "./modal-dialog.tsx";

/** A dialog that runs a command with its settings, which start at the first choice unless `firstField` names another. `onClosed` puts the focus back where it was. */
export function SettingsDialog(props: {
	title: string;
	class: string;
	dialog: ReturnType<typeof commandDialog>;
	firstField?: string;
	onClosed: () => void;
	children: JSX.Element;
}) {
	return (
		<ModalDialog
			title={props.title}
			class={props.class}
			isOpen={props.dialog.isOpen()}
			firstField={props.firstField ?? "select"}
			onCancel={props.dialog.close}
			onClosed={props.onClosed}
		>
			{props.children}
		</ModalDialog>
	);
}
