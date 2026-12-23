import type { JsonValue, OpenedFile, Openware } from "@openware/tool-sdk";
import { createSignal } from "solid-js";
import { attempt } from "../../shared/attempt.ts";
import { buildPdf } from "./logic/build-pdf.ts";
import { buildReport, type Inspection } from "./logic/build-report.ts";
import { checksum } from "./logic/checksum.ts";
import { parseHistory } from "./logic/parse-history.ts";
import { readHistory } from "./logic/read-history.ts";
import { sessionTitle } from "./logic/session-title.ts";

const HISTORY_PATH = "inspect/history.json";

/** The session's state: the inspected files by name, with what was measured. The files stay where they were. */
function sessionState(history: readonly Inspection[]): JsonValue {
	return { inspected: history.map(({ name, size, checksum }) => ({ name, size, checksum })) };
}

/** The history a session shows at start: its own saved state, or for a new session the list this device kept last. */
async function startingHistory(openware: Openware): Promise<Inspection[]> {
	const saved = await openware.session.load();
	if (saved === null) return parseHistory(await openware.scratch.read(HISTORY_PATH));
	return readHistory(typeof saved === "object" && !Array.isArray(saved) ? saved.inspected : null);
}

/** Keeps `history` in this device's scratch storage and in the session's state. */
async function keep(openware: Openware, history: Inspection[]): Promise<void> {
	await openware.scratch.write(HISTORY_PATH, new TextEncoder().encode(JSON.stringify(history)));
	const title = sessionTitle(history);
	await openware.session.save(sessionState(history), title === undefined ? {} : { title });
}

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
export function createInspectState(openware: Openware) {
	const [history, setHistory] = createSignal<Inspection[]>([]);
	const [busy, setBusy] = createSignal(false);
	const [error, setError] = createSignal<string | null>(null);

	// Saved first, so the list never shows rows that scratch storage and the session do not hold.
	async function persist(next: Inspection[]): Promise<void> {
		await keep(openware, next);
		setHistory(next);
	}

	async function add(files: OpenedFile[]): Promise<void> {
		setBusy(true);
		try {
			const added = await inspectAll(files);
			await persist([...added, ...history()]);
			await openware.telemetry.event("file_inspected", { count: added.length });
			await openware.ui.toast(
				`Inspected ${added.length} file${added.length === 1 ? "" : "s"}`,
				"success",
			);
		} finally {
			setBusy(false);
		}
	}

	const report = () => ({
		name: "checksums.txt",
		type: "text/plain",
		data: new TextEncoder().encode(buildReport(history())),
	});

	return {
		history,
		busy,
		error,
		load: () =>
			attempt(async () => {
				setHistory(await startingHistory(openware));
			}, setError),
		inspect: () =>
			attempt(async () => {
				const files = await openware.files.open({ multiple: true });
				if (files.length > 0) await add(files);
			}, setError),
		saveReport: () =>
			attempt(async () => {
				const saved = await openware.files.save(report());
				if (saved) await openware.telemetry.event("report_saved", { entries: history().length });
			}, setError),
		/** Hands the report to another app, without saving it first. */
		sendReport: () =>
			attempt(async () => {
				await openware.files.send([report()]);
			}, setError),
		/** Prints the report, laid out as pages. */
		printReport: () =>
			attempt(async () => {
				await openware.files.print({
					name: "checksums.pdf",
					data: buildPdf(buildReport(history())),
				});
			}, setError),
		clear: () =>
			attempt(async () => {
				const confirmed = await openware.ui.dialog({
					title: "Clear history?",
					message: "This removes every inspected file from the list.",
					confirmLabel: "Clear",
					tone: "danger",
				});
				if (confirmed) await persist([]);
			}, setError),
	};
}
