import { For } from "solid-js";
import type { Track } from "../../../model/project.ts";
import { keysOf } from "../logic/keys-of.ts";
import "./note-keys.css";

/** The pitch classes of the black keys, from C. */
const BLACK = [1, 3, 6, 8, 10];

/** A note track's keys as rows from the lowest up: the piano keyboard of its vertical scale, or with `lanes` the shaded rows behind its notes. */
export function NoteKeys(props: { track: Track; lanes?: boolean }) {
	return (
		<div class="note-keys" classList={{ "note-keys--lanes": props.lanes }} aria-hidden="true">
			<For each={keysOf(props.track.notes)}>
				{(pitch) => (
					<span
						class="note-keys__key"
						classList={{ "note-keys__key--black": BLACK.includes(pitch % 12) }}
					/>
				)}
			</For>
		</div>
	);
}
