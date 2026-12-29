import type { PressColour, PressTableTools } from "@openware/tool-sdk/headless";
import { createSignal } from "solid-js";
import { AUTOMATIC, type LineStyle, sideLine } from "./box-elements.ts";
import type { SideLine } from "./box-sides.ts";
import { currentDocument } from "./document.ts";
import { colourElement } from "./text-colour.ts";
import type { Theme } from "./theme.ts";
import { readColour } from "./written-colour.ts";

/** The style of a pen that takes borders away. */
export const NO_BORDER = "No Border";

export type PenStyle = LineStyle | typeof NO_BORDER;

/** What the borders of cells are drawn with. */
export interface TablePen {
	readonly style: PenStyle;
	/** Points. */
	readonly weight: number;
	/** The name of a colour, or Automatic. */
	readonly colour: string;
}

const FIRST_PEN: TablePen = { style: "Single solid line", weight: 0.5, colour: AUTOMATIC };

const [tablePen, setTablePen] = createSignal(FIRST_PEN);

/** What a click on a cell's side does: paints it, or gives the pen its look. Null while it does neither. */
const [borderTool, setBorderTool] = createSignal<"painter" | "sampler" | null>(null);

/** Whether dashed lines show where cells have no border. */
const [gridlines, setGridlines] = createSignal(false);

export { borderTool, gridlines, setBorderTool, setGridlines, setTablePen, tablePen };

/** Starts a session with the pen as it is at first, and nothing switched on. */
export function startTableTools(): void {
	setTablePen(FIRST_PEN);
	setBorderTool(null);
	setGridlines(false);
}

/** The line that a pen draws, or null for one that takes borders away. */
export function penLine({ style, weight, colour }: TablePen, theme: Theme): SideLine | null {
	return style === NO_BORDER ? null : sideLine({ style, width: weight, colour }, theme);
}

function penColour(name: string, theme: Theme): PressColour {
	const names = { value: "val", theme: "themeColor" };
	return (
		readColour(colourElement(name, theme), names, theme) ?? { hex: "#000000", theme: AUTOMATIC }
	);
}

/** The pen and the switches of the Table menu, as the session's state has them. */
export function tableToolsState(): PressTableTools {
	const { style, weight, colour } = tablePen();
	return {
		pen: { style, weight, colour: penColour(colour, currentDocument().looks.theme) },
		borderPainter: borderTool() === "painter",
		drawTable: false,
		eraser: false,
		gridlines: gridlines(),
	};
}
