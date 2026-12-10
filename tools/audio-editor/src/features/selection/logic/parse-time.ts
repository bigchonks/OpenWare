const NUMBER = /^(\d+\.?\d*|\.\d+)$/;

/** Seconds from a typed time, hh:mm:ss.mmm, mm:ss.mmm or a number of seconds; undefined when unreadable. */
export function parseTime(text: string): number | undefined {
	const parts = text.trim().split(":");
	if (parts.length > 3 || !parts.every((part) => NUMBER.test(part))) return undefined;
	return parts.reduce((total, part) => total * 60 + Number(part), 0);
}
