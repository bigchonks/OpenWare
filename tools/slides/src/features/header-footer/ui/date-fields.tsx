import { createUniqueId, type JSX } from "solid-js";
import { CheckField } from "../../../shared/ui/check-field.tsx";
import { ChoiceField } from "../../../shared/ui/choice-field.tsx";
import { TextField } from "../../../shared/ui/text-field.tsx";
import { t } from "../../../text.ts";
import { type DateSettings, datesNow, languageChoices } from "../state.ts";
import "./date-fields.css";

/** One of the two ways to show the date, with its own fields below it. */
function DateKind(props: {
	label: string;
	group: string;
	isChosen: boolean;
	disabled: boolean;
	onChoose: () => void;
	children: JSX.Element;
}) {
	return (
		<div class="date-fields__kind">
			<label class="date-fields__choice">
				<input
					type="radio"
					name={props.group}
					checked={props.isChosen}
					disabled={props.disabled}
					onChange={() => props.onChoose()}
				/>
				{props.label}
			</label>
			<div class="date-fields__own">{props.children}</div>
		</div>
	);
}

/** Date and time, which shows the date as it is each time the presentation opens or a fixed text. */
export function DateFields(props: {
	settings: DateSettings;
	onType: (typed: Partial<DateSettings>) => void;
}) {
	const group = createUniqueId();
	const isAutomatic = () => props.settings.update === "automatic";
	const formats = () =>
		datesNow(props.settings.language).map((label, index) => ({ value: String(index + 1), label }));
	return (
		<div class="date-fields">
			<CheckField
				label={t("header-footer.date-time")}
				checked={props.settings.dateTime}
				onChange={(dateTime) => props.onType({ dateTime })}
			/>
			<div class="date-fields__kinds" role="radiogroup" aria-label={t("header-footer.date-kind")}>
				<DateKind
					label={t("date-time.update")}
					group={group}
					isChosen={isAutomatic()}
					disabled={!props.settings.dateTime}
					onChoose={() => props.onType({ update: "automatic" })}
				>
					<ChoiceField
						label={t("header-footer.format")}
						value={String(props.settings.format)}
						choices={formats()}
						disabled={!props.settings.dateTime || !isAutomatic()}
						onChange={(format) => props.onType({ format: Number(format) })}
					/>
					<ChoiceField
						label={t("date-time.language")}
						value={props.settings.language}
						choices={languageChoices()}
						disabled={!props.settings.dateTime || !isAutomatic()}
						onChange={(language) => props.onType({ language })}
					/>
				</DateKind>
				<DateKind
					label={t("header-footer.fixed")}
					group={group}
					isChosen={!isAutomatic()}
					disabled={!props.settings.dateTime}
					onChoose={() => props.onType({ update: "fixed" })}
				>
					<TextField
						label={t("header-footer.fixed-date")}
						value={props.settings.fixedDate}
						disabled={!props.settings.dateTime || isAutomatic()}
						onType={(fixedDate) => props.onType({ fixedDate })}
					/>
				</DateKind>
			</div>
		</div>
	);
}
