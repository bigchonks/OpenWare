import type { PlacedLine } from "../../../model/layout.ts";
import { TipAreas } from "../../../shared/ui/tip-areas.tsx";
import { noteAreas } from "../state.ts";

/** What shows a note's text while the pointer rests on its mark in a line. */
export function NoteAreas(props: { placed: PlacedLine }) {
	return <TipAreas areas={noteAreas(props.placed)} height={props.placed.box.line.height} />;
}
