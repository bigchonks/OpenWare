import { Repeat } from "lucide-solid";
import { runCommand } from "../../../model/command.ts";
import { transport } from "../../../model/transport.ts";
import { IconButton } from "../../../shared/ui/icon-button.tsx";
import { t } from "../../../text.ts";
import { loopingCommand } from "../state.ts";

/** The Transport toolbar's Enable Looping toggle, pressed while looping is on. */
export function LoopingButton() {
	return (
		<IconButton
			label={t("Enable Looping")}
			keys="L"
			icon={Repeat}
			pressed={transport.looping}
			onClick={() => runCommand(loopingCommand)}
		/>
	);
}
