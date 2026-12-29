import { ListChecks } from "lucide-solid";
import { IconButton } from "../../../shared/ui/icon-button.tsx";
import { t } from "../../../text.ts";
import { selectsSeveral, setSelectsSeveral } from "../state.ts";

/** The Select Several toggle of a touch screen: while it is on, each tap on a track's name adds the track to the selected ones or takes it out, as Ctrl and a click do. */
export function SelectSeveralButton() {
	return (
		<span class="touch-only">
			<IconButton
				label={t("Select Several")}
				icon={ListChecks}
				pressed={selectsSeveral()}
				onClick={() => setSelectsSeveral(!selectsSeveral())}
			/>
		</span>
	);
}
