import type { HeadlessSession } from "@openware/tool-sdk/headless";
import { createSignal, Show } from "solid-js";
import { setProblem } from "../../../model/document.ts";
import { DialogButtons } from "../../../shared/ui/dialog-buttons.tsx";
import { t } from "../../../text.ts";
import { setWatermarkDialog, watermarkDialog } from "../state.ts";
import "./watermark-dialog.css";

/** The Add watermark dialog: the watermark text, Apply, which runs document.watermark through
 * `session`, and Cancel. Missing text shows as an alert in the dialog, which stays open. */
export function WatermarkDialog(props: { session: HeadlessSession }) {
	const [text, setText] = createSignal("");
	const [missing, setMissing] = createSignal(false);
	const close = () => watermarkDialog()?.close();
	const reset = () => {
		if (missing()) setProblem(null);
		setMissing(false);
	};
	const apply = () =>
		props.session.run("document.watermark", { text: text() }).then(close, () => setMissing(true));
	return (
		<dialog ref={setWatermarkDialog} aria-labelledby="watermark-title" onClose={reset}>
			<form method="dialog" class="watermark-dialog__form">
				<h2 id="watermark-title">{t("document.watermark")}</h2>
				<label for="watermark-text">{t("watermark.text")}</label>
				<input
					id="watermark-text"
					type="text"
					value={text()}
					onInput={(event) => setText(event.currentTarget.value)}
				/>
				<Show when={missing()}>
					<p role="alert">{t("watermark.missing")}</p>
				</Show>
				<DialogButtons
					confirm={t("dialog.apply")}
					onCancel={close}
					onConfirm={() => void apply()}
				/>
			</form>
		</dialog>
	);
}
