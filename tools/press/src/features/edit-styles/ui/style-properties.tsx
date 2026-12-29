import { createMemo } from "solid-js";
import { relatedChoices } from "../../../model/related-choices.ts";
import { STYLE_TYPES, type StyleType } from "../../../model/style-arguments.ts";
import { ListSetting } from "../../../shared/ui/list-setting.tsx";
import { NameField } from "../../../shared/ui/name-field.tsx";
import { t } from "../../../text.ts";
import { choiceLabel, type StyleForm } from "../state.ts";

/** The settings that go when a style of paragraphs becomes one of text, or the other way round. */
const NO_LONGER_THERE = {
	...{ basedOn: undefined, next: undefined, paragraph: undefined, tabs: undefined },
	...{ borders: undefined, numbering: undefined, autoUpdate: undefined },
};

/** The Properties of a style: its name, what it is for, and the styles it goes with. */
export function StyleProperties(props: {
	form: StyleForm;
	/** Whether the style is still to be made. */
	isNew: boolean;
}) {
	const settings = () => props.form.draft().settings;
	const choices = createMemo(() => {
		const { document, id } = props.form.draft();
		return relatedChoices(document, id);
	});
	/** The style's name before another one is typed for it. */
	const ownName = () => settings().name.split(",")[0] ?? "";
	const isStandard = () => {
		const { document, id } = props.form.draft();
		return document.looks.styles.paragraphDefault === id;
	};
	const chooseType = (type: StyleType) => {
		const isOther = (type === "Character") !== (settings().type === "Character");
		props.form.change(isOther ? { ...NO_LONGER_THERE, type } : { type });
	};
	const chooseNext = (next: string) => {
		const isItself = props.isNew && next === ownName();
		props.form.change({ next: isItself ? undefined : next });
	};
	return (
		<fieldset class="style-form__part">
			<legend>{t("edit-styles.properties")}</legend>
			<NameField name={props.form.name()} onType={props.form.setName} />
			<ListSetting
				label={t("edit-styles.type")}
				choices={STYLE_TYPES}
				chosen={settings().type}
				nameOf={(type) => t(`edit-styles.type-${type}`)}
				disabled={!props.isNew}
				onChoose={chooseType}
			/>
			<ListSetting
				label={t("edit-styles.based-on")}
				choices={choices().bases}
				chosen={settings().basedOn}
				nameOf={choiceLabel}
				disabled={isStandard()}
				onChoose={(basedOn) => props.form.change({ basedOn })}
			/>
			<ListSetting
				label={t("edit-styles.next")}
				choices={choices().next}
				chosen={settings().next}
				nameOf={(name) => (name === ownName() ? props.form.name() : choiceLabel(name))}
				disabled={settings().type === "Character"}
				onChoose={chooseNext}
			/>
		</fieldset>
	);
}
