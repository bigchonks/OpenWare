import { Asterisk, ChartSpline, MousePointer2, Pencil } from "lucide-solid";
import type { JSX } from "solid-js";
import { runCommand } from "../../../model/command.ts";
import { IconButton } from "../../../shared/ui/icon-button.tsx";
import { t, translate } from "../../../text.ts";
import { toolCommands } from "../state.ts";

/** The Tools toolbar: a toggle per tool, pressed while it is chosen, then the controls it is given. */
export function ToolsToolbar(props: { children?: JSX.Element }) {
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
			{props.children}
		</div>
	);
}
