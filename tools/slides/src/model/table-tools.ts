import type { SlidesTableTools } from "@openware/tool-sdk/headless";
import { batch, createSignal } from "solid-js";
import { colourInside } from "./colour.ts";
import { currentSlide } from "./document.ts";
import { dashSettings, LINE_CHOICES } from "./line-settings.ts";
import { schemeColour } from "./shape-style.ts";
import { emuOf } from "./units.ts";
import { element, type XmlElement } from "./xml.ts";

/** The styles of Table > Pen Style by the names that commands take, with the dash that each draws. */
export const PEN_STYLES = {
	"Solid line": "solid",
	Dashed: "dash",
	Dotted: "round-dot",
	"Dash dot": "dash-dot",
	"Dash dot dot": "long-dash-dot-dot",
	"Long dashed": "long-dash",
	"Long dash dot": "long-dash-dot",
} as const satisfies Readonly<Record<string, keyof typeof LINE_CHOICES.dash>>;

export type PenStyle = keyof typeof PEN_STYLES;

export const PEN_STYLE_NAMES = Object.keys(PEN_STYLES) as readonly PenStyle[];

/** The weights of Table > Pen Weight, in points. */
export const PEN_WEIGHTS = [0.25, 0.5, 0.75, 1, 1.5, 2.25, 3, 4.5, 6] as const;

/** The pen that borders are drawn with. */
interface Pen {
	readonly style: PenStyle;
	/** In points. */
	readonly weight: number;
	/** The element of its colour. */
	readonly colour: XmlElement;
}

const NEW_PEN: Pen = { style: "Solid line", weight: 1, colour: schemeColour("tx1") };

const [pen, setPen] = createSignal<Pen>(NEW_PEN);
/** Whether the slide editor shows where the cells of tables without borders meet. */
const [gridlines, setGridlines] = createSignal(true);

export { gridlines, setGridlines };

/** Changes the pen, and keeps what is not given. */
export function changePen(change: Partial<Pen>): void {
	setPen((current) => ({ ...current, ...change }));
}

/** Starts with the usual pen and with gridlines, as a new session does. */
export function resetTableTools(): void {
	batch(() => {
		setPen(NEW_PEN);
		setGridlines(true);
	});
}

/** The line that the pen draws, as an element of a cell named `name`, such as a:lnL. */
export function penLine(name: string): XmlElement {
	const { style, weight, colour } = pen();
	const { dash = "solid", cap = "flat" } = dashSettings(PEN_STYLES[style]);
	const attributes = {
		w: emuOf(weight),
		cap: LINE_CHOICES.cap[cap],
		cmpd: "sng",
		algn: "ctr",
	};
	return element(name, attributes, [
		element("a:solidFill", {}, [colour]),
		element("a:prstDash", { val: LINE_CHOICES.dash[dash] }),
		element("a:round"),
		element("a:headEnd", { type: "none", w: "med", len: "med" }),
		element("a:tailEnd", { type: "none", w: "med", len: "med" }),
	]);
}

/** The pen, and whether gridlines show, as the state tells them. The pen's colour is as the current slide shows it. */
export function tableTools(): Pick<SlidesTableTools, "pen" | "gridlines"> {
	const { style, weight, colour } = pen();
	const slide = currentSlide();
	const shown = slide && colourInside(element("a:solidFill", {}, [colour]), slide.colours);
	return {
		pen: {
			style,
			weight,
			colour: shown ?? { hex: "#000000", theme: "Text 1", transparency: 0 },
		},
		gridlines: gridlines(),
	};
}
