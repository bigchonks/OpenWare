import { Show } from "solid-js";
import { getSpec, type SpecProject } from "../api.ts";
import { formatPercent, shortCommit } from "../format.ts";
import { createPolled } from "../polled.ts";
import { settings } from "../settings.ts";
import { Keyed } from "../ui/keyed.tsx";
import { Loaded, Section, Updated } from "../ui/loaded.tsx";

function TaskState(props: { done: boolean; doneLabel: string }) {
	return (
		<span class={`badge badge--task-${props.done ? "done" : "open"}`}>
			{props.done ? props.doneLabel : "open"}
		</span>
	);
}

function ProjectSpec(props: { id: string; project: SpecProject }) {
	return (
		<Section id={`project-${props.id}`} title={props.id}>
			<p>
				Emission share {formatPercent(props.project.emission_share)}.
				{props.project.paused ? " Merges are paused." : ""}
			</p>
			<div class="table-scroll">
				<table>
					<caption>Features, by priority group (1 is the most important)</caption>
					<thead>
						<tr>
							<th scope="col">Priority</th>
							<th scope="col">Feature</th>
							<th scope="col">Criteria</th>
						</tr>
					</thead>
					<tbody>
						<Keyed each={props.project.features} key={(feature) => feature.id}>
							{(feature) => (
								<tr>
									<td>{feature().priority}</td>
									<th scope="row">
										<code>{feature().id}</code>
										<div>{feature().summary}</div>
										<Show when={feature().depends_on.length > 0}>
											<div>Depends on {feature().depends_on.join(", ")}</div>
										</Show>
									</th>
									<td>
										<ul class="plain-list">
											<Keyed each={feature().criteria} key={(criterion) => criterion.id}>
												{(criterion) => (
													<li>
														<code>{criterion().id}</code>{" "}
														<TaskState done={criterion().met} doneLabel="met" />
													</li>
												)}
											</Keyed>
										</ul>
									</td>
								</tr>
							)}
						</Keyed>
					</tbody>
				</table>
			</div>
			<Show when={props.project.bugs.length > 0} fallback={<p>No bugs listed.</p>}>
				<div class="table-scroll">
					<table>
						<caption>Bugs</caption>
						<thead>
							<tr>
								<th scope="col">Bug</th>
								<th scope="col">Feature</th>
								<th scope="col">Severity</th>
								<th scope="col">State</th>
							</tr>
						</thead>
						<tbody>
							<Keyed each={props.project.bugs} key={(bug) => bug.id}>
								{(bug) => (
									<tr>
										<th scope="row">
											<code>{bug().id}</code>
											<div>{bug().summary}</div>
										</th>
										<td>
											<code>{bug().feature}</code>
										</td>
										<td>{bug().severity}</td>
										<td>
											<TaskState done={bug().fixed} doneLabel="fixed" />
										</td>
									</tr>
								)}
							</Keyed>
						</tbody>
					</table>
				</div>
			</Show>
		</Section>
	);
}

export function SpecPage() {
	const spec = createPolled(settings.coordinator, getSpec);
	return (
		<>
			<h1>Spec state</h1>
			<p>
				Open criteria and bugs are the tasks miners work on. A criterion is met, and a bug fixed,
				once a merged submission verifies it.
			</p>
			<Updated polled={spec} />
			<Loaded polled={spec}>
				{(loaded) => (
					<>
						<p>
							As of main <code>{shortCommit(loaded().main_commit)}</code>.
						</p>
						<Keyed each={Object.entries(loaded().projects)} key={([id]) => id}>
							{(entry) => <ProjectSpec id={entry()[0]} project={entry()[1]} />}
						</Keyed>
					</>
				)}
			</Loaded>
		</>
	);
}
