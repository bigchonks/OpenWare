import { createSignal, Show } from "solid-js";
import { createLedgerPages, isOldestPage } from "../ledger.ts";
import { createPolled } from "../polled.ts";
import { settings } from "../settings.ts";
import { LedgerTable } from "../ui/ledger-table.tsx";
import { Loaded, Updated } from "../ui/loaded.tsx";

export function LedgerPage() {
	const [back, setBack] = createSignal(0);
	const loadPage = createLedgerPages();
	// The page on show stays until the page asked for has loaded, and the pager under it goes by
	// the page on show: `back` is ahead of it while a load is under way or has failed.
	const ledger = createPolled(settings.coordinator, (connection) => loadPage(connection, back()), {
		key: back,
		keepValueAcrossKeys: true,
	});
	// Asking again for a page whose load failed tries it again.
	const show = (page: number) => {
		if (page !== back()) setBack(page);
		else if (!ledger.loading()) void ledger.refresh();
	};
	return (
		<>
			<div class="intro">
				<h1>Ledger</h1>
				<p>
					Every decision the coordinator makes, appended in order and signed with its hotkey. Each
					record holds the hash of the one before it, so validators can check the whole chain
					against the chain's reveals and their own score reports. The raw records are at{" "}
					<code>{settings.coordinator().baseUrl}/v1/ledger</code>.
				</p>
			</div>
			<Loaded polled={ledger}>
				{(page) => (
					<Show when={page().head >= 0} fallback={<p>The ledger is empty.</p>}>
						<LedgerTable records={page().records} caption="Ledger records, newest first" />
						<div class="pager">
							<button
								type="button"
								disabled={page().back === 0}
								onClick={() => show(page().back - 1)}
							>
								Newer records
							</button>
							<button
								type="button"
								disabled={isOldestPage(page().head, page().back)}
								onClick={() => show(page().back + 1)}
							>
								Older records
							</button>
						</div>
					</Show>
				)}
			</Loaded>
			<Updated polled={ledger} />
		</>
	);
}
