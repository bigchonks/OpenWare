import { For } from "solid-js";
import type { LedgerRecord } from "../api.ts";
import { describeRecord } from "../ledger.ts";
import { href } from "../router.ts";

export function LedgerTable(props: { records: LedgerRecord[]; caption: string }) {
	return (
		<div class="table-scroll">
			<table>
				<caption>{props.caption}</caption>
				<thead>
					<tr>
						<th scope="col">Seq</th>
						<th scope="col">Round</th>
						<th scope="col">Kind</th>
						<th scope="col">Record</th>
						<th scope="col">Hash</th>
					</tr>
				</thead>
				<tbody>
					<For each={props.records}>
						{(record) => (
							<tr>
								<th scope="row">{record.seq}</th>
								<td>
									<a href={href(`rounds/${record.round}`)}>{record.round}</a>
								</td>
								<td>{record.kind}</td>
								<td>
									<details>
										<summary>{describeRecord(record)}</summary>
										<pre class="record-body">{JSON.stringify(record.body, null, 2)}</pre>
									</details>
								</td>
								<td>
									<code title={record.hash}>{record.hash.slice(0, 12)}</code>
								</td>
							</tr>
						)}
					</For>
				</tbody>
			</table>
		</div>
	);
}
