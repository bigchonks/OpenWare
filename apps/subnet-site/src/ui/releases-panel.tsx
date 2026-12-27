import { createSignal, For, Show } from "solid-js";
import { formatCount, formatUtc, shortCommit, shortId } from "../format.ts";
import {
	type Environment,
	promoteStaging,
	type Release,
	type ReleaseState,
	type Review,
	type ReviewFinding,
	rollBack,
	type Schedule,
	setDisabledTools,
	setSchedule,
	type ToolRelease,
} from "../release-api.ts";
import { settings } from "../settings.ts";
import { ConfirmForm } from "./confirm-form.tsx";
import { Keyed } from "./keyed.tsx";
import { Section } from "./loaded.tsx";
import { TargetField, targetOptions, targetProblem } from "./target-field.tsx";

const ENVIRONMENTS: Environment[] = ["staging", "production"];

function ReleaseFacts(props: { release: Release }) {
	return (
		<dl class="facts">
			<dt>Release</dt>
			<dd>
				<code>{props.release.id}</code>
			</dd>
			<dt>Published</dt>
			<dd>{formatUtc(props.release.created_at)}</dd>
			<dt>Commit</dt>
			<dd>
				<code>{shortCommit(props.release.commit)}</code>
			</dd>
			<Show when={props.release.from}>
				<dt>Promoted from</dt>
				<dd>
					<code>{props.release.from}</code>
				</dd>
			</Show>
		</dl>
	);
}

/** The releases an environment can go back to, newest first: its history without what it serves. */
export function earlierReleases(history: readonly string[], current: string | undefined): string[] {
	return history.filter((id) => id !== current);
}

/** The release a rollback restores: the one picked while it is still on offer, else the newest. */
export function rollbackTarget(picked: string, earlier: readonly string[]): string {
	return earlier.includes(picked) ? picked : (earlier[0] ?? "");
}

function RollbackForm(props: {
	environment: Environment;
	history: string[];
	current: string | undefined;
	onDone: () => void;
}) {
	const earlier = () => earlierReleases(props.history, props.current);
	const [picked, setPicked] = createSignal("");
	const chosen = () => rollbackTarget(picked(), earlier());
	// The release shown for confirmation. Releases keep arriving while the owner reads it, so
	// what is confirmed is this one, not whatever the form would choose by then.
	const [reviewed, setReviewed] = createSignal("");
	const id = () => `rollback-${props.environment}`;
	return (
		<Show when={earlier().length > 0} fallback={<p>No earlier release to roll back to.</p>}>
			<ConfirmForm
				id={id()}
				reviewLabel={`Review ${props.environment} rollback`}
				confirmLabel={`Roll back ${props.environment}`}
				summary={() => `${props.environment} will serve release ${reviewed()}.`}
				onReview={() => setReviewed(chosen())}
				run={async () => {
					if (!earlier().includes(reviewed()))
						throw new Error("The releases changed while this was open. Review the rollback again.");
					const { release } = await rollBack(settings.releases(), props.environment, reviewed());
					setPicked("");
					return `${props.environment} now serves ${release.id}.`;
				}}
				onDone={props.onDone}
				connection={settings.releases}
				needsReason={false}
			>
				<label class="field">
					<span>Release to restore</span>
					<select onChange={(event) => setPicked(event.currentTarget.value)}>
						<For each={earlier()}>
							{(release) => (
								<option value={release} selected={release === chosen()}>
									{release}
								</option>
							)}
						</For>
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

/** The tools the environments serve now, by ID. */
export function servedTools(state: ReleaseState): string[] {
	return ENVIRONMENTS.flatMap((environment) =>
		(state.environments[environment].current?.tools ?? []).map((tool) => tool.id),
	);
}

function DisabledToolsForm(props: { disabled: string[]; served: string[]; onDone: () => void }) {
	const [tool, setTool] = createSignal("");
	const [off, setOff] = createSignal(true);
	const options = () => {
		const listed = targetOptions(props.served, props.disabled);
		return listed.length > 0 ? listed : null;
	};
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
				validate={() => targetProblem(tool().trim(), options(), "tool")}
				run={async () => {
					const saved = await setDisabledTools(settings.releases(), next());
					setTool("");
					return `Turned-off tools: ${saved.disabled_tools.join(", ") || "none"}.`;
				}}
				onDone={props.onDone}
				connection={settings.releases}
				needsReason={false}
			>
				<TargetField
					label="Tool ID"
					name="tool"
					noun="tool"
					value={tool()}
					options={options()}
					typedHint="No release lists a tool yet, so this ID is not checked. Type it exactly."
					onChange={setTool}
				/>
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

/** Where the security review of an app's new staging build stands. */
export function reviewLabel(review: Review | null): string {
	if (review === null) return "Waiting for its review";
	return review.verdict === "passed" ? "Passed" : `Held, ${review.severity}`;
}

/** The high and critical findings of a review that held a build. */
export function seriousFindings(review: Review | null): ReviewFinding[] {
	if (review?.verdict !== "held") return [];
	return review.findings.filter(
		(finding) => finding.severity === "high" || finding.severity === "critical",
	);
}

/** What promoting by hand does, naming the tools whose new build has not passed its review. */
export function promotionSummary(reviews: ReleaseState["reviews"]): string {
	const unpassed = Object.entries(reviews)
		.filter(([, review]) => review?.verdict !== "passed")
		.map(([tool]) => tool);
	return unpassed.length === 0
		? "Production will serve the current staging release."
		: `Production will serve the current staging release as it is, including builds whose security review has not passed: ${unpassed.join(", ")}.`;
}

export interface AppBuild {
	id: string;
	name: string;
	production: ToolRelease | undefined;
	staging: ToolRelease | undefined;
}

/** Every app either environment serves, with its build in each. */
export function appBuilds({ environments }: ReleaseState): AppBuild[] {
	const production = environments.production.current?.tools ?? [];
	const staging = environments.staging.current?.tools ?? [];
	const names = new Map([...production, ...staging].map((tool) => [tool.id, tool.name]));
	return [...names].map(([id, name]) => ({
		id,
		name,
		production: production.find((tool) => tool.id === id),
		staging: staging.find((tool) => tool.id === id),
	}));
}

function Build(props: { tool: ToolRelease | undefined }) {
	return (
		<Show when={props.tool} fallback="None">
			{(tool) => (
				<>
					<code>{shortId(tool().build)}</code>
					<div class="hint">from {shortCommit(tool().commit)}</div>
				</>
			)}
		</Show>
	);
}

function ReviewCell(props: { review: Review | null }) {
	const serious = () => seriousFindings(props.review);
	return (
		<>
			<span class={`badge badge--review-${props.review?.verdict ?? "waiting"}`}>
				{reviewLabel(props.review)}
			</span>
			<Show when={props.review?.note}>
				<p class="hint">{props.review?.note}</p>
			</Show>
			<Show when={serious().length > 0}>
				<details>
					<summary>{formatCount(serious().length, "serious finding")}</summary>
					<ul>
						<For each={serious()}>
							{(finding) => (
								<li>
									<code>{finding.file}</code>: {finding.summary}
								</li>
							)}
						</For>
					</ul>
				</details>
			</Show>
		</>
	);
}

function BuildsTable(props: { state: ReleaseState }) {
	const review = (id: string) => props.state.reviews[id];
	return (
		<Section id="release-builds" title="Apps">
			<p class="hint">
				A scheduled promotion takes a new staging build only once its security review has passed.
			</p>
			<div class="table-scroll">
				<table>
					<thead>
						<tr>
							<th scope="col">App</th>
							<th scope="col">Production</th>
							<th scope="col">Staging</th>
							<th scope="col">Security review</th>
						</tr>
					</thead>
					<tbody>
						<Keyed each={appBuilds(props.state)} key={(app) => app.id}>
							{(app) => (
								<tr>
									<th scope="row">
										{app().name}
										<Show when={props.state.disabled_tools.includes(app().id)}>
											{" "}
											<span class="badge badge--review-held">Turned off</span>
										</Show>
									</th>
									<td>
										<Build tool={app().production} />
									</td>
									<td>
										<Show
											when={app().staging?.build !== app().production?.build}
											fallback="Same build"
										>
											<Build tool={app().staging} />
										</Show>
									</td>
									<td>
										<Show when={review(app().id) !== undefined} fallback="Nothing new">
											<ReviewCell review={review(app().id) ?? null} />
										</Show>
									</td>
								</tr>
							)}
						</Keyed>
					</tbody>
				</table>
			</div>
		</Section>
	);
}

/** When the schedule promotes staging next, in words. */
export function nextPromotion(schedule: Schedule, now = new Date()): string {
	if (!schedule.enabled || schedule.hours_utc.length === 0) return "No promotion is scheduled";
	const hours = [...schedule.hours_utc].sort((a, b) => a - b);
	const later = hours.find((hour) => hour > now.getUTCHours());
	const hour = String(later ?? hours[0]).padStart(2, "0");
	return `Next promotion ${later === undefined ? "tomorrow" : "today"} at ${hour}:00 UTC`;
}

function PromotionCard(props: { state: ReleaseState; onDone: () => void }) {
	return (
		<section class="card" aria-labelledby="release-promotion">
			<h3 id="release-promotion">Promotion</h3>
			<p>Last promoted staging release: {props.state.last_promoted ?? "none"}</p>
			<p>Held back by the last scheduled promotion: {props.state.held.join(", ") || "none"}</p>
			<p>
				Promoting here sends staging to production as it is, without waiting for security reviews,
				and empties the held-back list.
			</p>
			<ConfirmForm
				id="promote"
				reviewLabel="Review promotion"
				confirmLabel="Promote staging to production"
				summary={() => promotionSummary(props.state.reviews)}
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
		</section>
	);
}

export function ReleasesPanel(props: { state: ReleaseState; onDone: () => void }) {
	return (
		<>
			<BuildsTable state={props.state} />
			<div class="release-grid">
				<PromotionCard state={props.state} onDone={props.onDone} />
				<section class="card" aria-labelledby="release-schedule">
					<h3 id="release-schedule">Schedule</h3>
					<p>{nextPromotion(props.state.schedule)}.</p>
					<ScheduleForm schedule={props.state.schedule} onDone={props.onDone} />
				</section>
				<DisabledToolsForm
					disabled={props.state.disabled_tools}
					served={servedTools(props.state)}
					onDone={props.onDone}
				/>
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
			</div>
		</>
	);
}
