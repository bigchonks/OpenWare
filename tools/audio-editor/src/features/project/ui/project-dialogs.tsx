import type { Openware } from "@openware/tool-sdk";
import { onMount, Show } from "solid-js";
import { NameDialog } from "../../../shared/ui/name-dialog.tsx";
import { t, translate } from "../../../text.ts";
import {
	type Answer,
	answer,
	nameOfProject,
	pending,
	prompt,
	setPending,
	setPrompt,
} from "../state.ts";
import "./project-dialogs.css";

/** Asks whether to save the changes made since the last save before they are discarded. */
function SaveChangesWindow(props: { openware: Openware }) {
	let dialog!: HTMLDialogElement;
	onMount(() => dialog.showModal());
	const reply = (choice: Answer) => void answer(props.openware, choice);
	return (
		<dialog
			ref={dialog}
			aria-labelledby="save-changes-heading"
			onClose={() => setPending(undefined)}
		>
			<div class="project-dialog">
				<h2 id="save-changes-heading">{t("Save changes?")}</h2>
				<p>{t("Save changes to {name}?", { name: nameOfProject() })}</p>
				<div class="project-dialog__actions">
					<button type="button" class="primary" onClick={() => reply("Yes")}>
						{t("Yes")}
					</button>
					<button type="button" onClick={() => reply("No")}>
						{t("No")}
					</button>
					<button type="button" onClick={() => reply("Cancel")}>
						{t("Cancel")}
					</button>
				</div>
			</div>
		</dialog>
	);
}

/** The Save changes? dialog and the project name prompt, each open while the project feature asks. */
export function ProjectDialogs(props: { openware: Openware }) {
	return (
		<>
			<Show when={pending()}>
				<SaveChangesWindow openware={props.openware} />
			</Show>
			<Show when={prompt()}>
				{(shown) => (
					<NameDialog
						title={translate(shown().title)}
						label={t("Project name")}
						value={shown().value}
						onOk={(name) => shown().done(name)}
						onClose={() => setPrompt(undefined)}
					/>
				)}
			</Show>
		</>
	);
}
