/** A picture as rows of pixels, each with its red, green, blue and opacity from 0 to 255. */
export interface Pixels {
	readonly width: number;
	readonly height: number;
	readonly data: Uint8ClampedArray<ArrayBuffer>;
}
