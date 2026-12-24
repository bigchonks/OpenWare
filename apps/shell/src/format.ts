export function formatBytes(bytes: number): string {
	if (bytes < 1024) return `${bytes} B`;
	const units = ["KB", "MB", "GB"];
	let value = bytes / 1024;
	let unit = 0;
	while (value >= 1024 && unit < units.length - 1) {
		value /= 1024;
		unit += 1;
	}
	const text = value.toFixed(value < 10 ? 1 : 0).replace(/\.0$/, "");
	return `${text} ${units[unit]}`;
}

export function formatDate(iso: string): string {
	return new Date(iso).toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" });
}

/** A calendar date without the time, from a timestamp in milliseconds or an ISO string. */
export function formatDay(value: number | string): string {
	return new Date(value).toLocaleDateString(undefined, { dateStyle: "medium" });
}

/** When something last changed: the time when it was today, Yesterday, or the date. */
export function formatEdited(value: number, now = Date.now()): string {
	const day = (time: number) => new Date(time).toDateString();
	if (day(value) === day(now)) {
		return new Date(value).toLocaleTimeString(undefined, { timeStyle: "short" });
	}
	if (day(value) === day(now - 86_400_000)) return "Yesterday";
	return formatDay(value);
}

/** A whole number with its thousands apart, such as 3,000. */
export const formatCount = (count: number): string => count.toLocaleString();

/** The day credits renew, such as 24 January. It starts at midnight UTC, wherever the person is. */
export const formatRenewal = (at: number): string =>
	new Date(at).toLocaleDateString(undefined, { day: "numeric", month: "long", timeZone: "UTC" });
