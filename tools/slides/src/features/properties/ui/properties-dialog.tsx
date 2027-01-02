import { createSignal, createUniqueId, For } from "solid-js";
import type { Session } from "../../../model/session.ts";
import { acceptOnEnter } from "../../../shared/accept-on-enter.ts";
import { DialogProblem } from "../../../shared/ui/dialog-problem.tsx";
import { OkCancel } from "../../../shared/ui/ok-cancel.tsx";
import { SettingsDialog } from "../../../shared/ui/settings-dialog.tsx";
import { TextField } from "../../../shared/ui/text-field.tsx";
import { t } from "../../../text.ts";
import { propertiesDialog, propertySettings, statisticsTexts } from "../state.ts";
import "./properties-dialog.css";

/** The properties below the title that are one line each, in the order the dialog shows them. */
const LINES = ["subject", "author", "tags", "categories"] as const;

/** What the presentation holds, which nobody can change here. */
function Statistics() {
	const id = createUniqueId();
	return (
		<div class="field">
			<span id={id}>{t("properties.statistics")}</span>
			<div class="well properties-dialog__statistics" role="status" aria-labelledby={id}>
				<For each={statisticsTexts()}>{(text) => <p>{text}</p>}</For>
			</div>
		</div>
	);
}

/** The dialog's fields, which start as the presentation has them, and its buttons. */
function PropertiesForm(props: { session: Session }) {
	const [settings, setSettings] = createSignal(propertySettings());
	const type = (typed: Partial<ReturnType<typeof settings>>) =>
		setSettings((before) => ({ ...before, ...typed }));
	const accept = () =>
		void propertiesDialog.run(props.session, "file.properties", { ...settings() });
	const line = (name: "title" | (typeof LINES)[number]) => (
		<TextField
			label={t(`properties.${name}`)}
			value={settings()[name]}
			onType={(text) => type({ [name]: text })}
		/>
	);
	return (
		<div class="properties-dialog__settings" role="none" onKeyDown={acceptOnEnter(accept)}>
			{line("title")}
			<div class="properties-dialog__lines">
				<For each={LINES}>{line}</For>
			</div>
			<label class="field">
				{t("properties.comments")}
				<textarea
					rows={3}
					value={settings().comments}
					onInput={(event) => type({ comments: event.currentTarget.value })}
				/>
			</label>
			<Statistics />
			<DialogProblem text={propertiesDialog.problem()} />
			<OkCancel onOk={accept} onCancel={propertiesDialog.close} />
		</div>
	);
}

/** Shows what the presentation holds, and asks for its title, author and other properties. `onClosed` puts the focus back where it was. */
export function PropertiesDialog(props: { session: Session; onClosed: () => void }) {
	return (
		<SettingsDialog
			title={t("file.properties")}
			class="properties-dialog"
			dialog={propertiesDialog}
			firstField="input"
			onClosed={props.onClosed}
		>
			<PropertiesForm session={props.session} />
		</SettingsDialog>
	);
}
