export function formatNumber(value: number, digits = 3): string {
	return Number.isFinite(value) ? value.toFixed(digits) : "-";
}

export function formatPercent(fraction: number, digits = 1): string {
	return Number.isFinite(fraction) ? `${(fraction * 100).toFixed(digits)}%` : "-";
}

/** An app's part of the subnet's emission, in words. */
export function formatShare(share: number): string {
	if (share <= 0) return "No emission";
	const percent = share * 100;
	return `${formatPercent(share, Number.isInteger(Number(percent.toFixed(1))) ? 0 : 1)} of emission`;
}

export function barPercent(value: number, max = 1): number {
	if (!Number.isFinite(value) || max <= 0) return 0;
	return Math.min(100, Math.max(0, (value / max) * 100));
}

function pad(value: number): string {
	return String(value).padStart(2, "0");
}

export function formatUtc(value: string | Date): string {
	const date = typeof value === "string" ? new Date(value) : value;
	if (Number.isNaN(date.getTime())) return "-";
	const day = `${date.getUTCFullYear()}-${pad(date.getUTCMonth() + 1)}-${pad(date.getUTCDate())}`;
	const time = `${pad(date.getUTCHours())}:${pad(date.getUTCMinutes())}:${pad(date.getUTCSeconds())}`;
	return `${day} ${time} UTC`;
}

export function formatDuration(seconds: number): string {
	if (!Number.isFinite(seconds) || seconds < 0) return "-";
	const hours = Math.floor(seconds / 3600);
	const minutes = Math.floor((seconds % 3600) / 60);
	const rest = Math.round(seconds % 60);
	const parts = [
		hours > 0 ? `${hours}h` : "",
		minutes > 0 ? `${minutes}m` : "",
		rest > 0 ? `${rest}s` : "",
	];
	return parts.filter((part) => part !== "").join(" ") || "0s";
}

/** Time left as a clock: `4:07`, or `1:04:07` from an hour up. */
export function formatCountdown(seconds: number): string {
	const left = Math.max(0, Math.floor(seconds));
	const hours = Math.floor(left / 3600);
	const minutes = Math.floor((left % 3600) / 60);
	return hours > 0 ? `${hours}:${pad(minutes)}:${pad(left % 60)}` : `${minutes}:${pad(left % 60)}`;
}

/** `1 feature`, `2 features`; a plural that is not the noun with an s is given. */
export function formatCount(count: number, noun: string, plural = `${noun}s`): string {
	return `${count} ${count === 1 ? noun : plural}`;
}

export function shortCommit(commit: string | null): string {
	return commit === null || commit === "" ? "-" : commit.slice(0, 8);
}

/** A ledger body field as text; a field that is missing or not a string is empty. */
export function text(value: unknown): string {
	return typeof value === "string" ? value : "";
}

/** A ledger body field as a number; a field that is missing or not a number is NaN, never 0. */
export function numeric(value: unknown): number {
	return typeof value === "number" ? value : Number.NaN;
}

/** The start of a hotkey, submission ID, build or hash. Commits use `shortCommit`. */
export function shortId(value: unknown): string {
	return text(value).slice(0, 12);
}

export function formatCounts(counts: Record<string, number>): string {
	const entries = Object.entries(counts).filter(([, count]) => count > 0);
	if (entries.length === 0) return "none";
	return entries
		.sort(([a], [b]) => a.localeCompare(b))
		.map(([status, count]) => `${status} ${count}`)
		.join(", ");
}

export function signalLabel(key: string): string {
	const text = key.replaceAll("_", " ");
	return text.charAt(0).toUpperCase() + text.slice(1);
}
