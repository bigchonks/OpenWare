import { STYLE_SCOPES } from "../../../model/style-arguments.ts";
import { RadioChoices } from "../../../shared/ui/radio-choices.tsx";
import { TickBox } from "../../../shared/ui/tick-box.tsx";
import { t } from "../../../text.ts";
import type { StyleForm } from "../state.ts";

/** Whether a style is in the gallery, whether formatting changes it, and which documents it is for. */
export function StyleSwitches(props: { form: StyleForm }) {
	const settings = () => props.form.draft().settings;
	const isNeverAutomatic = () => {
		const { document, id } = props.form.draft();
		return settings().type === "Character" || document.looks.styles.paragraphDefault === id;
	};
	return (
		<div class="style-form__switches">
			<TickBox
				label={t("edit-styles.add-to-gallery")}
				checked={settings().addToGallery}
				onChange={(addToGallery) => props.form.change({ addToGallery })}
			/>
			<TickBox
				label={t("edit-styles.auto-update")}
				checked={settings().autoUpdate}
				disabled={isNeverAutomatic()}
				onChange={(autoUpdate) => props.form.change({ autoUpdate })}
			/>
			<RadioChoices
				label={t("edit-styles.scope")}
				choices={STYLE_SCOPES.map((scope) => [scope, t(`edit-styles.scope-${scope}`)] as const)}
				chosen={settings().scope}
				onChoose={(scope) => props.form.change({ scope })}
			/>
		</div>
	);
}
