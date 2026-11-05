import { createSignal, For, Show } from "solid-js";
import { formatUtc } from "../format.ts";
import {
	type Environment,
	promoteStaging,
	type Release,
	type ReleaseState,
	rollBack,
	type Schedule,
	setDisabledTools,
	setSchedule,
} from "../release-api.ts";
import { settings } from "../settings.ts";
import { ConfirmForm } from "./confirm-form.tsx";

const ENVIRONMENTS: Environment[] = ["staging", "production"];
const short = (value: string) => value.slice(0, 12);

function ReleaseFacts(props: { release: Release }) {
	return (
		<>
			<dl class="facts">
				<dt>Release</dt>
				<dd>
					<code>{props.release.id}</code>
				</dd>
				<dt>Published</dt>
				<dd>{formatUtc(props.release.created_at)}</dd>
				<dt>Commit</dt>
				<dd>
					<code>{short(props.release.commit)}</code>
				</dd>
				<Show when={props.release.from}>
					<dt>Promoted from</dt>
					<dd>
						<code>{props.release.from}</code>
					</dd>
				</Show>
			</dl>
			<div class="table-scroll">
				<table>
					<thead>
						<tr>
							<th scope="col">Tool</th>
							<th scope="col">Build</th>
							<th scope="col">Built from</th>
						</tr>
					</thead>
					<tbody>
						<For each={props.release.tools}>
							{(tool) => (
								<tr>
									<td>{tool.name}</td>
									<td>
										<code>{short(tool.build)}</code>
									</td>
									<td>
										<code>{short(tool.commit)}</code>
									</td>
								</tr>
							)}
						</For>
					</tbody>
				</table>
			</div>
		</>
	);
}

function RollbackForm(props: {
	environment: Environment;
	history: string[];
	current: string | undefined;
	onDone: () => void;
}) {
	const earlier = () => props.history.filter((id) => id !== props.current);
	const [target, setTarget] = createSignal("");
	const chosen = () => target() || earlier()[0] || "";
	const id = () => `rollback-${props.environment}`;
	return (
		<Show when={earlier().length > 0} fallback={<p>No earlier release to roll back to.</p>}>
			<ConfirmForm
				id={id()}
				reviewLabel={`Review ${props.environment} rollback`}
				confirmLabel={`Roll back ${props.environment}`}
				summary={() => `${props.environment} will serve release ${chosen()}.`}
				run={async () => {
					const { release } = await rollBack(settings.releases(), props.environment, chosen());
					return `${props.environment} now serves ${release.id}.`;
				}}
				onDone={props.onDone}
				connection={settings.releases}
				needsReason={false}
			>
				<label class="field">
					<span>Release to restore</span>
					<select value={chosen()} onChange={(event) => setTarget(event.currentTarget.value)}>
						<For each={earlier()}>{(release) => <option value={release}>{release}</option>}</For>
					</select>
				</label>
			</ConfirmForm>
		</Show>
	);
}

export function parseHours(text: string): number[] | null {
	const parts = text
		.split(",")
		.map((part) => part.trim())
		.filter(Boolean);
	const hours = parts.map(Number);
	const valid = hours.every((hour) => Number.isInteger(hour) && hour >= 0 && hour <= 23);
	return valid && new Set(hours).size === hours.length ? hours : null;
}

function ScheduleForm(props: { schedule: Schedule; onDone: () => void }) {
	const [enabled, setEnabled] = createSignal(props.schedule.enabled);
	const [hours, setHours] = createSignal(props.schedule.hours_utc.join(", "));
	return (
		<ConfirmForm
			id="schedule"
			reviewLabel="Review schedule"
			confirmLabel="Save schedule"
			summary={() =>
				enabled()
					? `Staging will be promoted at ${hours() || "no hour"} UTC.`
					: "Scheduled promotion will stop."
			}
			run={async () => {
				const parsed = parseHours(hours());
				if (parsed === null)
					throw new Error("Hours must be whole numbers from 0 to 23, separated by commas.");
				const saved = await setSchedule(settings.releases(), {
					enabled: enabled(),
					hours_utc: parsed,
				});
				return `Schedule saved: ${saved.schedule.enabled ? saved.schedule.hours_utc.join(", ") : "off"}.`;
			}}
			onDone={props.onDone}
			connection={settings.releases}
			needsReason={false}
		>
			<label class="field field--inline">
				<input
					type="checkbox"
					checked={enabled()}
					onChange={(event) => setEnabled(event.currentTarget.checked)}
				/>
				<span>Promote on a schedule</span>
			</label>
			<label class="field">
				<span>Hours (UTC, comma separated)</span>
				<input
					type="text"
					value={hours()}
					onInput={(event) => setHours(event.currentTarget.value)}
				/>
			</label>
		</ConfirmForm>
	);
}

function DisabledToolsForm(props: { disabled: string[]; onDone: () => void }) {
	const [tool, setTool] = createSignal("");
	const [off, setOff] = createSignal(true);
	const next = () => {
		const id = tool().trim();
		const rest = props.disabled.filter((entry) => entry !== id);
		return off() ? [...rest, id] : rest;
	};
	return (
		<section class="card" aria-labelledby="release-tools">
			<h3 id="release-tools">Turned-off tools</h3>
			<p>
				A turned-off tool disappears from the shell and its origin answers 404 in every environment,
				without changing any release.
			</p>
			<Show when={props.disabled.length > 0} fallback={<p>No tool is turned off.</p>}>
				<ul>
					<For each={props.disabled}>
						{(id) => (
							<li>
								<code>{id}</code>
							</li>
						)}
					</For>
				</ul>
			</Show>
			<ConfirmForm
				id="disabled-tools"
				reviewLabel="Review change"
				confirmLabel={off() ? "Turn off tool" : "Turn on tool"}
				summary={() => `${off() ? "Turn off" : "Turn on"} ${tool().trim()}.`}
				run={async () => {
					if (tool().trim() === "") throw new Error("Enter a tool ID.");
					const saved = await setDisabledTools(settings.releases(), next());
					setTool("");
					return `Turned-off tools: ${saved.disabled_tools.join(", ") || "none"}.`;
				}}
				onDone={props.onDone}
				connection={settings.releases}
				needsReason={false}
			>
				<label class="field">
					<span>Tool ID</span>
					<input
						type="text"
						name="tool"
						required
						autocomplete="off"
						value={tool()}
						onInput={(event) => setTool(event.currentTarget.value)}
					/>
				</label>
				<fieldset class="choice">
					<legend>Action</legend>
					<label>
						<input type="radio" name="tool-off" checked={off()} onChange={() => setOff(true)} />
						Turn off
					</label>
					<label>
						<input type="radio" name="tool-off" checked={!off()} onChange={() => setOff(false)} />
						Turn on
					</label>
				</fieldset>
			</ConfirmForm>
		</section>
	);
}

export function ReleasesPanel(props: { state: ReleaseState; onDone: () => void }) {
	return (
		<div class="release-grid">
			<For each={ENVIRONMENTS}>
				{(environment) => (
					<section class="card" aria-labelledby={`release-${environment}`}>
						<h3 id={`release-${environment}`}>
							{environment === "staging" ? "Staging" : "Production"}
						</h3>
						<Show
							when={props.state.environments[environment].current}
							fallback={<p>No release yet.</p>}
						>
							{(release) => <ReleaseFacts release={release()} />}
						</Show>
						<RollbackForm
							environment={environment}
							history={props.state.environments[environment].history}
							current={props.state.environments[environment].current?.id}
							onDone={props.onDone}
						/>
					</section>
				)}
			</For>
			<section class="card" aria-labelledby="release-promotion">
				<h3 id="release-promotion">Promotion</h3>
				<p>Last promoted staging release: {props.state.last_promoted ?? "none"}</p>
				<ConfirmForm
					id="promote"
					reviewLabel="Review promotion"
					confirmLabel="Promote staging to production"
					summary={() => "Production will serve the current staging release."}
					run={async () => {
						const outcome = await promoteStaging(settings.releases());
						return outcome.promoted
							? `Production now serves ${outcome.release?.id}.`
							: "Nothing to promote.";
					}}
					onDone={props.onDone}
					connection={settings.releases}
					needsReason={false}
				/>
				<ScheduleForm schedule={props.state.schedule} onDone={props.onDone} />
			</section>
			<DisabledToolsForm disabled={props.state.disabled_tools} onDone={props.onDone} />
		</div>
	);
}
