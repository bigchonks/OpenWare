import { command, runCommand } from "../../model/command.ts";
import { preferences } from "../../model/preferences.ts";
import { isAudio, project } from "../../model/project.ts";
import { runInSession } from "../../model/session-parts.ts";

/** With Type to create a label on and audio selected, typing outside a text field adds a label. */
export const typeLabelCommand = command(
	"label.type",
	"Type to Create a Label",
	undefined,
	({ text }) => {
		const audioSelected = project.tracks.some((track) => track.selected && isAudio(track));
		if (preferences.typeToCreateALabel && audioSelected) runInSession("label.add", { text });
	},
);

/** Printable key, no Ctrl or Alt, outside a text field. */
export function typeOnKey(event: KeyboardEvent): void {
	const printable = event.key.length === 1 && event.key !== " ";
	if (!printable || event.ctrlKey || event.metaKey || event.altKey) return;
	if (!preferences.typeToCreateALabel) return;
	event.preventDefault();
	runCommand(typeLabelCommand, { text: event.key });
}
