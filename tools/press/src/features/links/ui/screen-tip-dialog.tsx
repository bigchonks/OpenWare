import { createSignal } from "solid-js";
import { SettingDialog } from "../../../shared/ui/setting-dialog.tsx";
import { t } from "../../../text.ts";

/** Asks for the text shown while the pointer is over a link. */
export function ScreenTipDialog(props: {
	open: boolean;
	screenTip: string;
	onAccept: (screenTip: string) => void;
	onClose: () => void;
}) {
	const [text, setText] = createSignal("");
	const fill = (dialog: HTMLDialogElement) => {
		setText(props.screenTip);
		dialog.querySelector("input")?.select();
	};
	const accept = () => props.onAccept(text());
	const onKeyDown = (event: KeyboardEvent) => {
		if (event.key !== "Enter" || event.isComposing) return;
		// The button that opened the dialog gets the focus back, and would take the key as a click.
		event.preventDefault();
		accept();
		props.onClose();
	};
	return (
		<SettingDialog
			open={props.open}
			title={t("links.set-screen-tip")}
			onOpen={fill}
			onAccept={accept}
			onClose={props.onClose}
		>
			<label class="field">
				{t("links.screen-tip-text")}
				<input
					type="text"
					autocomplete="off"
					value={text()}
					onInput={(event) => setText(event.currentTarget.value)}
					onKeyDown={onKeyDown}
				/>
			</label>
		</SettingDialog>
	);
}
