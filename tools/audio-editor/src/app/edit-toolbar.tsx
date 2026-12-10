import {
	ClipboardPaste,
	Copy,
	Crop,
	type LucideProps,
	Redo2,
	ScanSearch,
	Scissors,
	SearchCode,
	Trash2,
	Undo2,
	UnfoldHorizontal,
	VolumeX,
	ZoomIn,
	ZoomOut,
} from "lucide-solid";
import { type Component, For, Show } from "solid-js";
import { type Command, runCommand } from "../model/command.ts";
import { IconButton } from "../shared/ui/icon-button.tsx";
import { t, translate } from "../text.ts";

type Button = [label: string, icon: Component<LucideProps>];

/** The toolbar's buttons in groups, each button named after the command it runs. */
const GROUPS: Button[][] = [
	[
		["Zoom In", ZoomIn],
		["Zoom Out", ZoomOut],
		["Zoom to Selection", ScanSearch],
		["Fit to Width", UnfoldHorizontal],
		["Zoom Toggle", SearchCode],
	],
	[
		["Trim audio outside selection", Crop],
		["Silence audio selection", VolumeX],
	],
	[
		["Undo", Undo2],
		["Redo", Redo2],
	],
];

/** The Cut/Copy/Paste toolbar's buttons. */
const CLIPBOARD: Button[][] = [
	[
		["Cut", Scissors],
		["Copy", Copy],
		["Paste", ClipboardPaste],
		["Delete", Trash2],
	],
];

/** The Edit toolbar's buttons from `commands`; with `clipboard`, the Cut/Copy/Paste toolbar. */
export function EditToolbar(props: { commands: Command[]; clipboard?: boolean }) {
	const find = (label: string) =>
		props.commands.find((command) => (command.label ?? command.name) === label);
	const button = ([label, icon]: Button) => (
		<Show when={find(label)}>
			{(command) => (
				<IconButton
					label={translate(label)}
					keys={command().keys}
					icon={icon}
					disabled={command().enabled?.() === false}
					onClick={() => runCommand(command())}
				/>
			)}
		</Show>
	);
	return (
		<div
			class="frame__toolbar"
			role="toolbar"
			aria-label={props.clipboard ? t("Cut/Copy/Paste") : t("Edit")}
		>
			<For each={props.clipboard ? CLIPBOARD : GROUPS}>
				{(group, i) => (
					<>
						<Show when={i() > 0}>
							<hr class="toolbar__divider" aria-orientation="vertical" />
						</Show>
						<For each={group}>{button}</For>
					</>
				)}
			</For>
		</div>
	);
}
