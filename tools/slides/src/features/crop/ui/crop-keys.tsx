import { listen } from "../../../model/listen.ts";
import { croppedPicture } from "../../../model/object-selection.ts";
import { runCommand, type Session } from "../../../model/session.ts";

/** Ends crop mode on Escape and Enter in `region`, the slide editor. It comes before the other keys of the editor, which would select nothing or edit text then. */
export function CropKeys(props: { session: Session; region: HTMLElement | undefined }) {
	const press = (event: KeyboardEvent) => {
		const isEnding = event.key === "Escape" || event.key === "Enter";
		if (!isEnding || croppedPicture() === undefined) return;
		event.preventDefault();
		event.stopImmediatePropagation();
		runCommand(props.session, "picture.crop-mode", { on: false });
	};
	listen(() => props.region, "keydown", press);
	return null;
}
