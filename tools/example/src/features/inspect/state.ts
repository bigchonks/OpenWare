import type { Suite } from "@suite/tool-sdk";
import { createSignal } from "solid-js";
import { buildReport, type Inspection } from "./logic/build-report.ts";
import { checksum } from "./logic/checksum.ts";
import { parseHistory } from "./logic/parse-history.ts";

const HISTORY_PATH = "inspect/history.json";

export function createInspectState(suite: Suite) {
	const [history, setHistory] = createSignal<Inspection[]>([]);
	const [busy, setBusy] = createSignal(false);

	async function persist(next: Inspection[]): Promise<void> {
		setHistory(next);
		await suite.scratch.write(HISTORY_PATH, new TextEncoder().encode(JSON.stringify(next)));
	}

	return {
		history,
		busy,
		async load(): Promise<void> {
			setHistory(parseHistory(await suite.scratch.read(HISTORY_PATH)));
		},
		async inspect(): Promise<void> {
			const files = await suite.files.open({ multiple: true });
			if (files.length === 0) return;
			setBusy(true);
			try {
				const added = await Promise.all(
					files.map(async (file) => ({
						name: file.name,
						size: file.size,
						checksum: await checksum(file.data),
					})),
				);
				await persist([...added, ...history()]);
				await suite.telemetry.event("file_inspected", { count: added.length });
				await suite.ui.toast(
					`Inspected ${added.length} file${added.length === 1 ? "" : "s"}`,
					"success",
				);
			} finally {
				setBusy(false);
			}
		},
		async saveReport(): Promise<void> {
			const saved = await suite.files.save({
				name: "checksums.txt",
				type: "text/plain",
				data: new TextEncoder().encode(buildReport(history())),
			});
			if (saved) await suite.telemetry.event("report_saved", { entries: history().length });
		},
		async clear(): Promise<void> {
			const confirmed = await suite.ui.dialog({
				title: "Clear history?",
				message: "This removes every inspected file from the list.",
				confirmLabel: "Clear",
				tone: "danger",
			});
			if (confirmed) await persist([]);
		},
	};
}
