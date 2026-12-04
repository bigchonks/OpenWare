import type { TelemetryProps } from "@openware/tool-sdk";
import { windowHeaders } from "./desktop-window.ts";

interface TelemetryRecord {
	at: number;
	source: string;
	name: string;
	props: TelemetryProps;
}

const LIMIT = 500;
const log: TelemetryRecord[] = [];

/** Each app may send this many events at once, then one more per `SEND_REFILL_MS`. */
export const SEND_BURST = 20;
export const SEND_REFILL_MS = 1000;

const FULL_MS = SEND_BURST * SEND_REFILL_MS;

/** An app's allowance, counted in the milliseconds that earn it: one event per `SEND_REFILL_MS`. */
interface Allowance {
	credit: number;
	at: number;
}

const allowances = new Map<string, Allowance>();

/** Takes one event from the app's allowance, or says it has none left. */
function admit(source: string): boolean {
	const now = Date.now();
	// An allowance untouched for this long is full again, which is what having none stored means.
	for (const [app, allowance] of allowances) {
		if (now - allowance.at >= FULL_MS) allowances.delete(app);
	}
	const last = allowances.get(source) ?? { credit: FULL_MS, at: now };
	const credit = Math.min(FULL_MS, last.credit + Math.max(0, now - last.at));
	const admitted = credit >= SEND_REFILL_MS;
	allowances.set(source, { credit: admitted ? credit - SEND_REFILL_MS : credit, at: now });
	return admitted;
}

/**
 * Sends a usage event to the analytics service; events are never retried or queued. An app that
 * reports faster than its allowance, as from a pointer or animation handler, has the extra events
 * dropped, because every one sent costs a request to the service.
 */
export function send(source: string, name: string, props: TelemetryProps = {}): void {
	if (!admit(source)) return;
	fetch("/api/telemetry", {
		method: "POST",
		credentials: "omit",
		keepalive: true,
		headers: { "Content-Type": "application/json", ...windowHeaders() },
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
		openwareTelemetry?: () => readonly TelemetryRecord[];
	}
}

window.openwareTelemetry = telemetryLog;
