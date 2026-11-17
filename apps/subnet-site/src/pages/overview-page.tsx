import { Show } from "solid-js";
import { getCurrentRound, getInfo, getSpec, type SpecProject } from "../api.ts";
import { formatPercent, formatUtc, shortCommit } from "../format.ts";
import { createPolled } from "../polled.ts";
import { href } from "../router.ts";
import { settings } from "../settings.ts";
import { Keyed } from "../ui/keyed.tsx";
import { Loaded, Section, Updated } from "../ui/loaded.tsx";

const TAO_RAO = 1e9;

function openCounts(project: SpecProject) {
	const criteria = project.features.flatMap((feature) => feature.criteria);
	return {
		criteria: criteria.filter((criterion) => !criterion.met).length,
		bugs: project.bugs.filter((bug) => !bug.fixed).length,
	};
}

export function OverviewPage() {
	const info = createPolled(settings.coordinator, getInfo);
	const round = createPolled(settings.coordinator, getCurrentRound);
	const spec = createPolled(settings.coordinator, getSpec);
	return (
		<>
			<h1>Subnet overview</h1>
			<Updated polled={[round, spec, info]} />
			<Section id="round" title="Current round">
				<Loaded polled={round}>
					{(current) => (
						<dl class="facts">
							<dt>Round</dt>
							<dd>
								<a href={href(`rounds/${current().number}`)}>{current().number}</a>
							</dd>
							<dt>Closes</dt>
							<dd>{formatUtc(current().closes_at)}</dd>
							<dt>Upload price</dt>
							<dd>{(current().upload_price_rao / TAO_RAO).toFixed(4)} alpha per blob</dd>
						</dl>
					)}
				</Loaded>
			</Section>
			<Section id="projects" title="Projects">
				<Loaded polled={spec}>
					{(loaded) => (
						<div class="table-scroll">
							<table>
								<thead>
									<tr>
										<th scope="col">Project</th>
										<th scope="col">Emission share</th>
										<th scope="col">Open criteria</th>
										<th scope="col">Open bugs</th>
										<th scope="col">State</th>
									</tr>
								</thead>
								<tbody>
									<Keyed each={Object.entries(loaded().projects)} key={([id]) => id}>
										{(entry) => (
											<tr>
												<th scope="row">
													<a href={href("spec")}>{entry()[0]}</a>
												</th>
												<td>{formatPercent(entry()[1].emission_share)}</td>
												<td>{openCounts(entry()[1]).criteria}</td>
												<td>{openCounts(entry()[1]).bugs}</td>
												<td>{entry()[1].paused ? "Paused" : "Active"}</td>
											</tr>
										)}
									</Keyed>
								</tbody>
							</table>
						</div>
					)}
				</Loaded>
			</Section>
			<Section id="coordinator" title="Coordinator">
				<Loaded polled={info}>
					{(loaded) => (
						<dl class="facts">
							<dt>Network</dt>
							<dd>Subnet {loaded().netuid}</dd>
							<dt>Ledger signer</dt>
							<dd>
								<code>{loaded().coordinator_hotkey}</code>
							</dd>
							<dt>Main</dt>
							<dd>
								<code>{shortCommit(loaded().main_commit)}</code>
							</dd>
							<dt>Version</dt>
							<dd>{loaded().version}</dd>
						</dl>
					)}
				</Loaded>
				<Show when={settings.coordinator().baseUrl}>
					<p>
						API: <code>{settings.coordinator().baseUrl}</code>
					</p>
				</Show>
			</Section>
		</>
	);
}
