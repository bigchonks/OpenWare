import type { Arguments } from "../../../model/command.ts";
import { OPTION_CHOICES } from "../../../model/option-arguments.ts";
import { ListSetting } from "../../../shared/ui/list-setting.tsx";
import { t } from "../../../text.ts";

type ListName = keyof typeof OPTION_CHOICES;
type Choice = (typeof OPTION_CHOICES)[ListName][number];

/** An option with a value from a list. */
export function OptionList(props: {
	name: ListName;
	chosen: Choice;
	onChange: (changed: Arguments) => void;
}) {
	return (
		<ListSetting<Choice>
			label={t(`options.${props.name}`)}
			choices={OPTION_CHOICES[props.name]}
			chosen={props.chosen}
			nameOf={(choice) => t(`options.${choice}`)}
			onChoose={(choice) => props.onChange({ [props.name]: choice })}
		/>
	);
}
