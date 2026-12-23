import { createEffect, createSignal, For, Show, untrack } from "solid-js";
import { DialogButtons } from "../../../shared/ui/dialog-buttons.tsx";
import { t } from "../../../text.ts";
import {
	closeSaveAs,
	FORMATS,
	type Format,
	type SaveHost,
	saveAsAsked,
	saveAsProblem,
	saveSettings,
	submitSaveAs,
} from "../state.ts";
import "./save-as-dialog.css";

/** The dialog's settings, which start as the open presentation gives them. The tool's frame lets no form submit, so Enter saves by itself. */
function SaveAsSettings(props: { host: SaveHost }) {
	const usual = untrack(() => saveSettings());
	const [name, setName] = createSignal(usual.name);
	const [format, setFormat] = createSignal(usual.format);
	const save = () => void submitSaveAs(props.host, { name: name(), format: format() });
	return (
		<div class="save-as-dialog__settings">
			<label class="field">
				{t("save-as.name")}
				<input
					type="text"
					autocomplete="off"
					value={name()}
					aria-invalid={saveAsProblem() !== null}
					aria-describedby={saveAsProblem() === null ? undefined : "save-as-problem"}
					onInput={(event) => setName(event.currentTarget.value)}
					onKeyDown={(event) => event.key === "Enter" && !event.isComposing && save()}
				/>
			</label>
			<label class="field">
				{t("save-as.type")}
				<select
					value={format()}
					onChange={(event) => setFormat(event.currentTarget.value as Format)}
				>
					<For each={FORMATS}>
						{(each) => <option value={each}>{t(`save-as.type-${each}`)}</option>}
					</For>
				</select>
			</label>
			<Show when={saveAsProblem()}>
				{(message) => (
					<p id="save-as-problem" role="alert" class="notice notice--danger">
						{message()}
					</p>
				)}
			</Show>
			<DialogButtons>
				<button type="button" class="primary" onClick={save}>
					{t("save-as.save")}
				</button>
				<button type="button" onClick={() => closeSaveAs(false)}>
					{t("dialog.cancel")}
				</button>
			</DialogButtons>
		</div>
	);
}

/** Asks for the name and type to save the presentation under, opening on the ones it has. */
export function SaveAsDialog(props: { host: SaveHost }) {
	let dialog: HTMLDialogElement | undefined;
	createEffect(() => {
		if (saveAsAsked() === null) {
			dialog?.close();
			return;
		}
		dialog?.showModal();
		dialog?.querySelector("input")?.select();
	});
	return (
		<dialog
			ref={dialog}
			class="save-as-dialog"
			aria-labelledby="save-as-title"
			onCancel={() => closeSaveAs(false)}
		>
			<h2 id="save-as-title">{t("save-as.title")}</h2>
			<Show when={saveAsAsked() !== null}>
				<SaveAsSettings host={props.host} />
			</Show>
		</dialog>
	);
}
