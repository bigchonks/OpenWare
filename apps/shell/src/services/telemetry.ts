import type { TelemetryProps } from "@suite/tool-sdk";

export interface TelemetryRecord {
	at: number;
	source: string;
	name: string;
	props: TelemetryProps;
}

const LIMIT = 500;
const log: TelemetryRecord[] = [];

/** Records a usage event. Phase 7 replaces this buffer with the analytics service. */
export function record(source: string, name: string, props: TelemetryProps = {}): void {
	log.push({ at: Date.now(), source, name, props });
	if (log.length > LIMIT) log.shift();
}

export function telemetryLog(): readonly TelemetryRecord[] {
	return log.slice();
}

declare global {
	interface Window {
		suiteTelemetry?: () => readonly TelemetryRecord[];
	}
}

window.suiteTelemetry = telemetryLog;
