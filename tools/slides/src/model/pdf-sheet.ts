import type { DrawnSlide } from "./presentation.ts";
import type { SheetCanvas } from "./sheet-canvas.ts";

/** A page's size, in points. */
export interface SheetSize {
	readonly width: number;
	readonly height: number;
}

/** A page to draw. */
export interface Sheet {
	readonly size: SheetSize;
	/** The slides whose comments follow it. */
	readonly slides: readonly DrawnSlide[];
	draw(canvas: SheetCanvas): Promise<void>;
}
