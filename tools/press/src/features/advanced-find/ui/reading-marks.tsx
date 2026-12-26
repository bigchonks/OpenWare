import type { PlacedLine } from "../../../model/layout.ts";
import { FoundMarks } from "../../../shared/ui/found-marks.tsx";
import { markedForReading } from "../state.ts";

/** Highlights what Reading Highlight marks in a line. */
export function ReadingMarks(props: { placed: PlacedLine }) {
	return <FoundMarks placed={props.placed} marked={markedForReading()} isKept={true} />;
}
