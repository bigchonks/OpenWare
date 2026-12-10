import { createUniqueId, onMount, Show } from "solid-js";
import { runCommand } from "../../../model/command.ts";
import { t } from "../../../text.ts";
import { discardCommand, offered, offeredName, recoverCommand, skipCommand } from "../state.ts";
import "./recover-dialog.css";

function RecoverWindow() {
	let dialog!: HTMLDialogElement;
	const heading = createUniqueId();
	onMount(() => dialog.showModal());
	return (
		<dialog
			ref={dialog}
			class="recover-dialog"
			aria-labelledby={heading}
			onCancel={(event) => {
				event.preventDefault();
				runCommand(skipCommand);
			}}
		>
			<h2 id={heading}>{t("Recover projects")}</h2>
			<p>{t("The tool ended without closing this project, which has unsaved changes:")}</p>
			<ul aria-label={t("Projects to recover")}>
				<li>{offeredName()}</li>
			</ul>
			<div class="recover-dialog__actions">
				<button type="button" onClick={() => runCommand(recoverCommand)}>
					{t("Recover")}
				</button>
				<button type="button" onClick={() => runCommand(discardCommand)}>
					{t("Discard")}
				</button>
				<button type="button" onClick={() => runCommand(skipCommand)}>
					{t("Skip")}
				</button>
			</div>
		</dialog>
	);
}

/** Recover projects, open at start when work was left unsaved. */
export function RecoverDialog() {
	return (
		<Show when={offered()}>
			<RecoverWindow />
		</Show>
	);
}
