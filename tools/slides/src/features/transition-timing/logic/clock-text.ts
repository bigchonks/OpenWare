/** Seconds as minutes and seconds with hundredths, such as 01:02.50. */
export function clockText(seconds: number): string {
	const hundredths = Math.round(seconds * 100);
	const minutes = Math.floor(hundredths / 6000);
	const rest = ((hundredths % 6000) / 100).toFixed(2);
	return `${String(minutes).padStart(2, "0")}:${rest.padStart(5, "0")}`;
}
