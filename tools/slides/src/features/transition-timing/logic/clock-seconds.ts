/** The seconds that a typed time tells, as 01:02.50, 1:2 or 62.5, or undefined for anything else. */
export function clockSeconds(text: string): number | undefined {
	const typed = /^(?:(\d{1,5}):)?(\d{1,6}(?:[.,]\d*)?)$/.exec(text.trim());
	if (typed === null) return undefined;
	const [, minutes = "0", seconds = ""] = typed;
	return Number(minutes) * 60 + Number(seconds.replace(",", "."));
}
