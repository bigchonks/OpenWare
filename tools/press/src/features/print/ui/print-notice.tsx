import { Show } from "solid-js";
import { t } from "../../../text.ts";
import { isHandingOver } from "../state.ts";
import "./print-notice.css";

/** Tells that the browser's print dialog is about to open, once the Print dialog is closed. */
export function PrintNotice() {
	return (
		<div aria-live="polite">
			<Show when={isHandingOver()}>
				<label class="print-notice">
					{t("print.handing-over")}
					<progress />
				</label>
			</Show>
		</div>
	);
}
