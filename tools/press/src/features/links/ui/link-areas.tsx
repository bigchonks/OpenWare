import type { PlacedLine } from "../../../model/layout.ts";
import { TipAreas } from "../../../shared/ui/tip-areas.tsx";
import { linkAreas } from "../state.ts";

/** What shows a link's ScreenTip or address while the pointer rests on its text in a line. */
export function LinkAreas(props: { placed: PlacedLine }) {
	return <TipAreas areas={linkAreas(props.placed)} height={props.placed.box.line.height} />;
}
