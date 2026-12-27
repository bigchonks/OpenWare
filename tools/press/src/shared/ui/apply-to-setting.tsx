import type { AppliedTo } from "../../model/apply-to.ts";
import { t } from "../../text.ts";
import { ListSetting } from "./list-setting.tsx";

/** Asks which part of the document a dialog sets up. */
export function ApplyToSetting(props: {
	choices: readonly AppliedTo[];
	chosen: AppliedTo;
	onChoose: (applyTo: AppliedTo) => void;
}) {
	return (
		<ListSetting
			label={t("columns.apply-to")}
			choices={props.choices}
			chosen={props.chosen}
			nameOf={(applyTo) => t(`columns.apply-${applyTo}`)}
			onChoose={props.onChoose}
		/>
	);
}
