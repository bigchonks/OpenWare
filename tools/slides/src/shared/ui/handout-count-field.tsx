import { HANDOUT_COUNTS, type HandoutCount } from "../../model/pdf-slide-sheets.ts";
import { t } from "../../text.ts";
import { ChoiceField } from "./choice-field.tsx";

/** How many slides go on each page of a handout. */
export function HandoutCountField(props: {
	value: HandoutCount;
	disabled?: boolean;
	onChange: (count: HandoutCount) => void;
}) {
	const choose = (chosen: string) => {
		const count = HANDOUT_COUNTS.find((each) => String(each) === chosen);
		if (count !== undefined) props.onChange(count);
	};
	return (
		<ChoiceField
			label={t("handout.per-page")}
			value={String(props.value)}
			choices={HANDOUT_COUNTS.map((count) => ({ value: String(count), label: String(count) }))}
			disabled={props.disabled ?? false}
			onChange={choose}
		/>
	);
}
