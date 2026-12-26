import { createSignal } from "solid-js";
import { acceptOnEnter } from "../../../shared/accept-on-enter.ts";
import { ModalDialog } from "../../../shared/ui/modal-dialog.tsx";
import { OkCancel } from "../../../shared/ui/ok-cancel.tsx";
import { TextField } from "../../../shared/ui/text-field.tsx";
import { t } from "../../../text.ts";

function Settings(props: { text: string; onAccept: (text: string) => void; onCancel: () => void }) {
	const [typed, setTyped] = createSignal(props.text);
	const accept = () => props.onAccept(typed());
	return (
		<div class="insert-link-dialog__settings" role="none" onKeyDown={acceptOnEnter(accept)}>
			<TextField label={t("link.screen-tip-text")} value={typed()} onType={setTyped} />
			<OkCancel onOk={accept} onCancel={props.onCancel} />
		</div>
	);
}

/** Asks for the text that shows while the pointer is over a link in the show. */
export function ScreenTipDialog(props: {
	isOpen: boolean;
	text: string;
	onAccept: (text: string) => void;
	onCancel: () => void;
}) {
	return (
		<ModalDialog
			title={t("link.screen-tip-title")}
			class="screen-tip-dialog"
			isOpen={props.isOpen}
			firstField="input"
			onCancel={props.onCancel}
		>
			<Settings text={props.text} onAccept={props.onAccept} onCancel={props.onCancel} />
		</ModalDialog>
	);
}
