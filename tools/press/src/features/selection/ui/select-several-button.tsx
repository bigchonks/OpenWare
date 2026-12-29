import { CopyCheck } from "lucide-solid";
import { selectsSeveral, setSelectsSeveral } from "../../../model/touch.ts";
import { IconButton } from "../../../shared/ui/icon-button.tsx";
import { t } from "../../../text.ts";

/** Has each tap add an object to the selection or take it out, for a finger that has no Shift to hold. A mouse sees no such button. */
export function SelectSeveralButton() {
	const label = () => t("edit.select-several");
	const run = () => setSelectsSeveral(!selectsSeveral());
	return (
		<span class="touch-only">
			<IconButton
				name={label()}
				action={{ label: label(), checked: selectsSeveral(), run }}
				icon={CopyCheck}
			/>
		</span>
	);
}
