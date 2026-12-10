/** The scale that fits a `width` by `height` page inside `target` without distorting it. */
export function fitScale(width: number, height: number, target: readonly [number, number]): number {
	return Math.min(target[0] / width, target[1] / height);
}
