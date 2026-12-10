/** The first of `base 1`, `base 2`... unused in `taken`. */
export function nextTrackName(base: string, taken: readonly string[]): string {
	let number = 1;
	while (taken.includes(`${base} ${number}`)) number++;
	return `${base} ${number}`;
}
