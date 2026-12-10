import { Asterisk, ChartSpline, MousePointer2, Pencil } from "lucide-solid";
import { runCommand } from "../../../model/command.ts";
import { IconButton } from "../../../shared/ui/icon-button.tsx";
import { t, translate } from "../../../text.ts";
import { toolCommands } from "../state.ts";

/** The Tools toolbar: a toggle per tool, pressed while it is chosen. */
export function ToolsToolbar() {
	const icons = [MousePointer2, ChartSpline, Pencil, Asterisk];
	return (
		<div class="frame__toolbar" role="toolbar" aria-label={t("Tools")}>
			{toolCommands.map((tool, index) => (
				<IconButton
					label={translate(tool.name)}
					keys={tool.keys}
					icon={icons[index] ?? MousePointer2}
					pressed={tool.checked?.() ?? false}
					onClick={() => runCommand(tool)}
				/>
			))}
		</div>
	);
}
