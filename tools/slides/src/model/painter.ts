import { createSignal } from "solid-js";
import { presentationNumber } from "./document.ts";

/** Whether the Format Painter is on: for the next object or text alone, or until it is turned off. */
export type PainterMode = "once" | "locked";

/** How the painter was turned on, and for which presentation, as opening another one turns it off. */
interface Painting {
	readonly mode: PainterMode;
	readonly presentation: number;
}

const [painting, setPainting] = createSignal<Painting | null>(null);

/** How the Format Painter is on now, or off. */
export function painter(): PainterMode | "off" {
	const now = painting();
	return now?.presentation === presentationNumber() ? now.mode : "off";
}

export function isPainting(): boolean {
	return painter() !== "off";
}

export function startPainting(mode: PainterMode): void {
	setPainting({ mode, presentation: presentationNumber() });
}

export function stopPainting(): void {
	setPainting(null);
}
