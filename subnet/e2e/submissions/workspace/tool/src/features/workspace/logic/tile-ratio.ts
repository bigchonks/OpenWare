/** The shape of a page tile's sheet: the CSS aspect ratio of the page as it shows, counting its
 * rotation, and whether it is wider than tall. */
export function tileRatio(page: { width: number; height: number; rotation: number }): {
	ratio: string;
	wide: boolean;
} {
	const turned = page.rotation % 180 !== 0;
	const [width, height] = turned ? [page.height, page.width] : [page.width, page.height];
	return { ratio: `${width} / ${height}`, wide: width > height };
}
