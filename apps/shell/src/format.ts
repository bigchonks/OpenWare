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
