import { createSignal, Show } from "solid-js";
import { getLedger, type LedgerRecord } from "../api.ts";
import { request } from "../errors.ts";
import { createPolled } from "../polled.ts";
import { settings } from "../settings.ts";
import { LedgerTable } from "../ui/ledger-table.tsx";
import { Loaded, Updated } from "../ui/loaded.tsx";

const PAGE = 50;

interface LedgerPage {
	head: number;
	records: LedgerRecord[];
}

/** `back` pages before the newest; page 0 holds the newest records. */
async function loadPage(connection: ReturnType<typeof settings.coordinator>, back: number) {
	const { seq } = await request<{ seq: number }>(connection, "/v1/ledger/head");
	const after = Math.max(-1, seq - PAGE * (back + 1));
	const limit = Math.min(PAGE, seq - after - PAGE * back);
	const records = limit > 0 ? await getLedger(connection, after, limit) : [];
	return { head: seq, records: [...records].reverse() } satisfies LedgerPage;
}

export function LedgerPage() {
	const [back, setBack] = createSignal(0);
	const ledger = createPolled(
		settings.coordinator,
		(connection) => loadPage(connection, back()),
		back,
	);
	const oldest = () => (ledger.value()?.records.at(-1)?.seq ?? 0) <= 0;
	return (
		<>
			<h1>Ledger</h1>
			<p>
				Every decision the coordinator makes, appended in order and signed with its hotkey. Each
				record holds the hash of the one before it, so validators can check the whole chain against
				the chain's reveals and their own score reports. The raw records are at{" "}
				<code>{settings.coordinator().baseUrl}/v1/ledger</code>.
			</p>
			<Updated polled={ledger} />
			<Loaded polled={ledger}>
				{(page) => (
					<Show when={page().records.length > 0} fallback={<p>The ledger is empty.</p>}>
						<LedgerTable records={page().records} caption="Ledger records, newest first" />
						<div class="pager">
							<button type="button" disabled={back() === 0} onClick={() => setBack(back() - 1)}>
								Newer records
							</button>
							<button type="button" disabled={oldest()} onClick={() => setBack(back() + 1)}>
								Older records
							</button>
						</div>
					</Show>
				)}
			</Loaded>
		</>
	);
}
