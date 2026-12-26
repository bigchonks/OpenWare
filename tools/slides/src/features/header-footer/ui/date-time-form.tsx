import { createSignal, For } from "solid-js";
import type { Session } from "../../../model/session.ts";
import { acceptOnEnter } from "../../../shared/accept-on-enter.ts";
import { CheckField } from "../../../shared/ui/check-field.tsx";
import { ChoiceField } from "../../../shared/ui/choice-field.tsx";
import { DialogProblem } from "../../../shared/ui/dialog-problem.tsx";
import { OkCancel } from "../../../shared/ui/ok-cancel.tsx";
import { t } from "../../../text.ts";
import {
	type DateTimeSettings,
	datesNow,
	dateTimeDialog,
	dateTimeSettings,
	languageChoices,
} from "../state.ts";
import "./date-time-form.css";

/** The list of formats, each as it writes the date and time now. A double-click takes one. */
function FormatList(props: {
	settings: DateTimeSettings;
	onChoose: (format: number) => void;
	onAccept: () => void;
}) {
	const formats = () => datesNow(props.settings.language);
	return (
		<label class="field">
			{t("date-time.formats")}
			<select
				class="date-time-form__formats"
				size={formats().length}
				onChange={(event) => props.onChoose(event.currentTarget.selectedIndex + 1)}
				onDblClick={() => props.onAccept()}
			>
				<For each={formats()}>
					{(text, index) => (
						<option selected={index() + 1 === props.settings.format}>{text}</option>
					)}
				</For>
			</select>
		</label>
	);
}

/** The Date and Time dialog's settings, which start at the first format of the browser's language, and its buttons. */
export function DateTimeForm(props: { session: Session }) {
	const [settings, setSettings] = createSignal(dateTimeSettings());
	const type = (typed: Partial<DateTimeSettings>) =>
		setSettings((before) => ({ ...before, ...typed }));
	const accept = () =>
		void dateTimeDialog.run(props.session, "insert.date-time", { ...settings() });
	return (
		<div class="date-time-form" role="none" onKeyDown={acceptOnEnter(accept)}>
			<FormatList settings={settings()} onChoose={(format) => type({ format })} onAccept={accept} />
			<ChoiceField
				label={t("date-time.language")}
				value={settings().language}
				choices={languageChoices()}
				onChange={(language) => type({ language })}
			/>
			<CheckField
				label={t("date-time.update")}
				checked={settings().update}
				onChange={(update) => type({ update })}
			/>
			<DialogProblem text={dateTimeDialog.problem()} />
			<OkCancel onOk={accept} onCancel={dateTimeDialog.close} />
		</div>
	);
}
