import { createEffect, createSignal, createUniqueId, For, Show } from "solid-js";
import { type DocumentFormat, problem } from "../../../model/document.ts";
import type { Host } from "../../../model/write-file.ts";
import { t } from "../../../text.ts";
import { closeSaveAs, FORMATS, saveAs, savingAs, suggestedFile } from "../state.ts";
import "./save-as-dialog.css";

/**
 * Asks for the name and type to save the document under, and stays open on a problem with them. It
 * holds no form element, as Openware's frame lets a tool submit none.
 */
export function SaveAsDialog(props: { host: Host }) {
	const [name, setName] = createSignal("");
	const [format, setFormat] = createSignal<DocumentFormat>("docx");
	const id = createUniqueId();
	let dialog: HTMLDialogElement | undefined;
	let nameInput: HTMLInputElement | undefined;
	createEffect(() => {
		if (!savingAs()) {
			dialog?.close();
			return;
		}
		const suggested = suggestedFile();
		setName(suggested.name);
		setFormat(suggested.format);
		dialog?.showModal();
		nameInput?.select();
	});
	const chooseFormat = (value: string) =>
		setFormat(FORMATS.find((each) => each === value) ?? "docx");
	const save = () => void saveAs(props.host, { name: name(), format: format() });
	return (
		<dialog
			ref={dialog}
			class="save-as-dialog"
			aria-labelledby={`${id}-title`}
			onCancel={() => closeSaveAs()}
		>
			<div class="save-as-dialog__form">
				<h2 id={`${id}-title`}>{t("save-as.title")}</h2>
				<Show when={savingAs() && problem()}>
					{(message) => (
						<p role="alert" class="notice notice--danger">
							{message()}
						</p>
					)}
				</Show>
				<label class="field">
					{t("save-as.name")}
					<input
						ref={nameInput}
						type="text"
						autocomplete="off"
						value={name()}
						onInput={(event) => setName(event.currentTarget.value)}
						onKeyDown={(event) => event.key === "Enter" && !event.isComposing && save()}
					/>
				</label>
				<label class="field">
					{t("save-as.type")}
					<select value={format()} onChange={(event) => chooseFormat(event.currentTarget.value)}>
						<For each={FORMATS}>
							{(each) => <option value={each}>{t(`save-as.${each}`)}</option>}
						</For>
					</select>
				</label>
				<div class="save-as-dialog__buttons">
					<button type="button" class="primary" onClick={save}>
						{t("file.save")}
					</button>
					<button type="button" onClick={() => closeSaveAs()}>
						{t("button.cancel")}
					</button>
				</div>
			</div>
		</dialog>
	);
}
