import { For, onMount, Show } from "solid-js";
import { goToStep, historyStep, historySteps } from "../../../model/history.ts";
import { t, translate } from "../../../text.ts";
import { historyOpen, setHistoryOpen } from "../state.ts";
import "./history-dialog.css";

/** Up and Down choose the step before or after the current one, and move the focus to it. */
function chooseByKey(event: KeyboardEvent): void {
	const index = { ArrowUp: historyStep() - 1, ArrowDown: historyStep() + 1 }[event.key];
	if (index === undefined || historySteps()[index] === undefined) return;
	event.preventDefault();
	goToStep(index);
	(event.currentTarget as HTMLElement).querySelectorAll("button").item(index).focus();
}

/** A window beside the tracks listing every step; choosing one undoes or redoes the project to it. */
function HistoryWindow() {
	let dialog!: HTMLDialogElement;
	onMount(() => dialog.show());
	return (
		<dialog
			ref={dialog}
			class="history-dialog"
			aria-labelledby="history-heading"
			onClose={() => setHistoryOpen(false)}
			onKeyDown={(event) => event.key === "Escape" && dialog.close()}
		>
			<h2 id="history-heading">{t("History")}</h2>
			<div
				class="history-dialog__steps"
				role="listbox"
				aria-label={t("Manage history")}
				onKeyDown={chooseByKey}
			>
				<For each={historySteps()}>
					{(step, i) => (
						<button
							type="button"
							role="option"
							aria-selected={i() === historyStep()}
							tabindex={i() === historyStep() ? 0 : -1}
							onClick={() => goToStep(i())}
						>
							{translate(step.description)}
						</button>
					)}
				</For>
			</div>
			<div class="history-dialog__actions">
				<button type="button" onClick={() => dialog.close()}>
					{t("Close")}
				</button>
			</div>
		</dialog>
	);
}

/** The History dialog, open while View > History has opened it. */
export function HistoryDialog() {
	return (
		<Show when={historyOpen()}>
			<HistoryWindow />
		</Show>
	);
}
