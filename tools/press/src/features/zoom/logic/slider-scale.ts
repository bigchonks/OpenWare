/** The least zoom, at a slider's left end, the one in its middle, and the most, at its right end. */
type Marks = readonly [least: number, middle: number, most: number];

/** Turns zooms into places on a slider, from -1 at its left end to 1 at its right one, and back. Each half is even in itself. */
export function sliderScale([least, middle, most]: Marks) {
	const span = (isLeft: boolean) => (isLeft ? middle - least : most - middle);
	return {
		placeOf: (percent: number) => (percent - middle) / span(percent < middle),
		percentAt: (place: number) => Math.round(middle + place * span(place < 0)),
	};
}
