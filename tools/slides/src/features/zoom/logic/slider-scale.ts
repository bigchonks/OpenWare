/** Per cent at the left end, in the middle and at the right end of a slider. */
type Marks = readonly [least: number, middle: number, most: number];

/** Where a zoom lies on a slider whose places run from 0 to 100, with the middle mark at 50. Each half is even in itself. */
function placeOf(percent: number, [least, middle, most]: Marks): number {
	if (percent <= middle) return ((percent - least) / (middle - least)) * 50;
	return 50 + ((percent - middle) / (most - middle)) * 50;
}

/** The zoom in whole per cent at a place on the slider. */
function percentAt(place: number, [least, middle, most]: Marks): number {
	if (place <= 50) return Math.round(least + (place / 50) * (middle - least));
	return Math.round(middle + ((place - 50) / 50) * (most - middle));
}

/** Turns zooms into places on a slider and back. */
export function sliderScale(marks: Marks) {
	return {
		placeOf: (percent: number) => placeOf(percent, marks),
		percentAt: (place: number) => percentAt(place, marks),
	};
}
