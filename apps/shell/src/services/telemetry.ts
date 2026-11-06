import type { TelemetryProps } from "@suite/tool-sdk";

interface TelemetryRecord {
	at: number;
	source: string;
	name: string;
	props: TelemetryProps;
}

const LIMIT = 500;
const log: TelemetryRecord[] = [];

/** Sends a usage event to the analytics service; events are never retried or queued. */
export function send(source: string, name: string, props: TelemetryProps = {}): void {
	fetch("/api/telemetry", {
		method: "POST",
		credentials: "omit",
		keepalive: true,
		headers: { "Content-Type": "application/json" },
		body: JSON.stringify({ tool: source, name, props }),
	}).catch(() => {});
}

/** Keeps the last events in memory, for debugging from the console. */
export function record(source: string, name: string, props: TelemetryProps = {}): void {
	log.push({ at: Date.now(), source, name, props });
	if (log.length > LIMIT) log.shift();
}

function telemetryLog(): readonly TelemetryRecord[] {
	return log.slice();
}

declare global {
	interface Window {
		suiteTelemetry?: () => readonly TelemetryRecord[];
	}
}

window.suiteTelemetry = telemetryLog;
