/** The part of a picture that holds every pixel which is no background, as shares of its sides: the whole where all is. */
export function keptPart(
	background: Uint8Array,
	{ width, height }: { readonly width: number; readonly height: number },
): { left: number; top: number; right: number; bottom: number } {
	let [left, top, right, bottom] = [width, height, 0, 0];
	background.forEach((isBackground, pixel) => {
		if (isBackground === 1) return;
		const column = pixel % width;
		const row = Math.floor(pixel / width);
		left = Math.min(left, column);
		right = Math.max(right, column + 1);
		top = Math.min(top, row);
		bottom = Math.max(bottom, row + 1);
	});
	if (right === 0) return { left: 0, top: 0, right: 1, bottom: 1 };
	return { left: left / width, top: top / height, right: right / width, bottom: bottom / height };
}
