import { Show } from "solid-js";
import { notice, setNotice } from "../../../model/effect.ts";
import { t, translate } from "../../../text.ts";

/** A message with OK, such as No audio selected for an effect chosen without audio, or an analyzer's result; Escape closes it too. */
export function NoticeDialog() {
	return (
		<Show when={notice()}>
			{(shown) => (
				<dialog
					ref={(message) => queueMicrotask(() => message.showModal())}
					aria-labelledby="notice-heading"
					onClose={() => setNotice(undefined)}
				>
					<div class="effect-dialog">
						<h2 id="notice-heading">{translate(shown().title)}</h2>
						<p>{translate(shown().text)}</p>
						<div class="effect-dialog__actions">
							<button type="button" class="primary" onClick={() => setNotice(undefined)}>
								{t("OK")}
							</button>
						</div>
					</div>
				</dialog>
			)}
		</Show>
	);
}
