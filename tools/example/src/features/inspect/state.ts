import type { OpenedFile, Suite } from "@suite/tool-sdk";
import { createSignal } from "solid-js";
import { attempt } from "../../shared/attempt.ts";
import { buildReport, type Inspection } from "./logic/build-report.ts";
import { checksum } from "./logic/checksum.ts";
import { parseHistory } from "./logic/parse-history.ts";

const HISTORY_PATH = "inspect/history.json";

function inspectAll(files: OpenedFile[]): Promise<Inspection[]> {
	return Promise.all(
		files.map(async (file) => ({
			name: file.name,
			size: file.size,
			checksum: await checksum(file.data),
		})),
	);
}

/** Every action reports a failure through `error` and never rejects. */
export function createInspectState(suite: Suite) {
	const [history, setHistory] = createSignal<Inspection[]>([]);
	const [busy, setBusy] = createSignal(false);
	const [error, setError] = createSignal<string | null>(null);

	// Saved first, so the list never shows rows that scratch storage does not hold.
	async function persist(next: Inspection[]): Promise<void> {
		await suite.scratch.write(HISTORY_PATH, new TextEncoder().encode(JSON.stringify(next)));
		setHistory(next);
	}

	async function add(files: OpenedFile[]): Promise<void> {
		setBusy(true);
		try {
			const added = await inspectAll(files);
			await persist([...added, ...history()]);
			await suite.telemetry.event("file_inspected", { count: added.length });
			await suite.ui.toast(
				`Inspected ${added.length} file${added.length === 1 ? "" : "s"}`,
				"success",
			);
		} finally {
			setBusy(false);
		}
	}

	return {
		history,
		busy,
		error,
		load: () =>
			attempt(async () => {
				setHistory(parseHistory(await suite.scratch.read(HISTORY_PATH)));
			}, setError),
		inspect: () =>
			attempt(async () => {
				const files = await suite.files.open({ multiple: true });
				if (files.length > 0) await add(files);
			}, setError),
		saveReport: () =>
			attempt(async () => {
				const saved = await suite.files.save({
					name: "checksums.txt",
					type: "text/plain",
					data: new TextEncoder().encode(buildReport(history())),
				});
				if (saved) await suite.telemetry.event("report_saved", { entries: history().length });
			}, setError),
		clear: () =>
			attempt(async () => {
				const confirmed = await suite.ui.dialog({
					title: "Clear history?",
					message: "This removes every inspected file from the list.",
					confirmLabel: "Clear",
					tone: "danger",
				});
				if (confirmed) await persist([]);
			}, setError),
	};
}
