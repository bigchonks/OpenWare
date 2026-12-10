const pad = (value: number, digits = 2) => String(value).padStart(digits, "0");

/** A time in seconds as hh:mm:ss.mmm, such as 00:00:00.250. */
export function formatTime(seconds: number): string {
	const milliseconds = Math.round(Math.max(0, seconds) * 1000);
	const hours = Math.floor(milliseconds / 3_600_000);
	const minutes = Math.floor(milliseconds / 60_000) % 60;
	const wholeSeconds = Math.floor(milliseconds / 1000) % 60;
	return `${pad(hours)}:${pad(minutes)}:${pad(wholeSeconds)}.${pad(milliseconds % 1000, 3)}`;
}
