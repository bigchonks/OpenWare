import type { TabAlignment } from "../../../model/paragraph-tabs.ts";

/** The lines of each kind of tab stop, in a box 12 wide and 12 high. */
const LINES: Readonly<Record<TabAlignment, string>> = {
	Left: "M4 2v8h6",
	Centre: "M6 2v8M2 10h8",
	Right: "M8 2v8H2",
	Decimal: "M6 2v8M2 10h8M9 6h1",
	Bar: "M6 1v10",
};

/** The sign of a kind of tab stop on the ruler. */
export function TabGlyph(props: { alignment: TabAlignment; size: number }) {
	return (
		<svg viewBox="0 0 12 12" width={props.size} height={props.size} aria-hidden="true">
			<path d={LINES[props.alignment]} fill="none" stroke="currentColor" stroke-width="1.5" />
		</svg>
	);
}
