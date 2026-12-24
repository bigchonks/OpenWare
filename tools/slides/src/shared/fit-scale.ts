interface Size {
	readonly width: number;
	readonly height: number;
}

/** The scale at which a slide is as large as fits a space, or 0 while there is no space. */
export function fitScale(slide: Size, space: Size): number {
	if (slide.width <= 0 || slide.height <= 0) return 0;
	return Math.max(0, Math.min(space.width / slide.width, space.height / slide.height));
}
