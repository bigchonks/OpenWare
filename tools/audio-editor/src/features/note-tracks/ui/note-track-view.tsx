import { For } from "solid-js";
import { project, type Track } from "../../../model/project.ts";
import { t } from "../../../text.ts";
import { keysOf } from "../logic/keys-of.ts";
import { noteName } from "../state.ts";
import { NoteKeys } from "./note-keys.tsx";
import "./note-track-view.css";

const span = () => project.view.end - project.view.start || 1;

/** A note track: its notes as bars, higher notes higher, across rows of piano keys, the black keys shaded; the notes are a list in time order, each named with its span. */
export function NoteTrackView(props: { track: Track }) {
	const keys = () => keysOf(props.track.notes);
	const share = (count: number) => `${(count / keys().length) * 100}%`;
	return (
		<div class="note-track">
			<NoteKeys track={props.track} lanes />
			<ul class="note-track__notes" aria-label={t("Notes")}>
				<For each={props.track.notes}>
					{(note) => (
						<li
							class="note-track__note"
							aria-label={t("{note}, {start} to {end} s", {
								note: noteName(note.pitch),
								start: note.start.toFixed(3),
								end: note.end.toFixed(3),
							})}
							style={{
								left: `${((note.start - project.view.start) / span()) * 100}%`,
								width: `${((note.end - note.start) / span()) * 100}%`,
								bottom: share(note.pitch - (keys()[0] ?? 0)),
								height: share(1),
							}}
						>
							{noteName(note.pitch)}
						</li>
					)}
				</For>
			</ul>
		</div>
	);
}
