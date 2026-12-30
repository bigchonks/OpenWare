import type { JsonValue, OpenedFile, Openware } from "@openware/tool-sdk";
import { createMemo, createSignal } from "solid-js";
import { type SharedDocument, sharedDocument } from "../../model/document.ts";
import { attempt } from "../../shared/attempt.ts";
import { buildPdf } from "./logic/build-pdf.ts";
import { buildReport, type Inspection } from "./logic/build-report.ts";
import { checksum } from "./logic/checksum.ts";
import { parseHistory } from "./logic/parse-history.ts";
import { readHistory } from "./logic/read-history.ts";
import { sessionTitle } from "./logic/session-title.ts";

const HISTORY_PATH = "inspect/history.json";

/** The files as the session's document holds them, with what was measured. The files stay where they were. */
const listed = (history: readonly Inspection[]): JsonValue =>
	history.map(({ name, size, checksum }) => ({ name, size, checksum }));

/** Starts a new session with the list this device kept last. A saved one has its own. */
async function start(openware: Openware, document: SharedDocument): Promise<void> {
	if ((await document.load()) !== null) return;
	const kept = parseHistory(await openware.scratch.read(HISTORY_PATH));
	if (kept.length > 0) document.show({ inspected: listed(kept) });
}

/** Keeps `history` in this device's scratch storage and in the session's document. */
async function keep(
	openware: Openware,
	document: SharedDocument,
	history: Inspection[],
): Promise<void> {
	await openware.scratch.write(HISTORY_PATH, new TextEncoder().encode(JSON.stringify(history)));
	await document.change({ inspected: listed(history) }, sessionTitle(history));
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
	const document = sharedDocument(openware);
	const history = createMemo(() => readHistory(document.now().inspected));
	const [busy, setBusy] = createSignal(false);
	const [error, setError] = createSignal<string | null>(null);

	async function add(files: OpenedFile[]): Promise<void> {
		setBusy(true);
		try {
			const added = await inspectAll(files);
			await keep(openware, document, [...added, ...history()]);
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
		load: () => attempt(() => start(openware, document), setError),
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
				if (confirmed) await keep(openware, document, []);
			}, setError),
	};
}
