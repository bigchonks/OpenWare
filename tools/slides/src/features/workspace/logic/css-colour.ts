/** A colour as the state gives it, written for CSS and SVG. */
export function cssColour({ hex, transparency }: { hex: string; transparency: number }): string {
	const opacity = Math.round((1 - transparency / 100) * 255);
	return transparency === 0 ? hex : `${hex}${opacity.toString(16).padStart(2, "0")}`;
}
