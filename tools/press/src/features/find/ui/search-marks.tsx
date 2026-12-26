import type { PlacedLine } from "../../../model/layout.ts";
import { FoundMarks } from "../../../shared/ui/found-marks.tsx";
import { markedResults } from "../state.ts";

/** Highlights what the Navigation pane's search finds in a line. */
export function SearchMarks(props: { placed: PlacedLine }) {
	return <FoundMarks placed={props.placed} marked={markedResults()} />;
}
