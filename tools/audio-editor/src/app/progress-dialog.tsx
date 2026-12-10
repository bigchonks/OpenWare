import { createUniqueId, onCleanup, onMount, Show } from "solid-js";
import { cancelProgress, progress } from "../model/progress.ts";
import { t, translate } from "../text.ts";
import "./progress-dialog.css";

/**
 * The progress dialog of an operation that takes more than a moment, named after its command: what
 * it is doing, a bar of how much is done, and Cancel, which Escape also chooses. It closes when the
 * operation ends.
 */
export function ProgressDialog() {
	return (
		<Show when={progress()}>
			{(shown) => {
				const heading = createUniqueId();
				const message = createUniqueId();
				let dialog!: HTMLDialogElement;
				onMount(() => dialog.showModal());
				onCleanup(() => dialog.close());
				const onCancel = (event: Event) => {
					event.preventDefault();
					cancelProgress();
				};
				return (
					<dialog ref={dialog} aria-labelledby={heading} onCancel={onCancel}>
						<div class="progress-dialog">
							<h2 id={heading}>{translate(shown().title)}</h2>
							<p id={message}>{shown().message}</p>
							<progress aria-labelledby={message} max={1} value={shown().done} />
							<div class="progress-dialog__actions">
								<button type="button" onClick={cancelProgress}>
									{t("Cancel")}
								</button>
							</div>
						</div>
					</dialog>
				);
			}}
		</Show>
	);
}
