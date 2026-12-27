import { createMemo, For, type JSX, Match, Show, Switch } from "solid-js";
import { getControls, getDashboard, getSpec } from "../api.ts";
import { attention } from "../attention.ts";
import { createPolled, type Polled } from "../polled.ts";
import { getAssistant, getCredits, getReleaseState } from "../release-api.ts";
import { OWNER_SECTIONS, type OwnerSection, ownerHref } from "../router.ts";
import { settings } from "../settings.ts";
import { AssistantSection } from "../ui/assistant-form.tsx";
import { AuditModelSection } from "../ui/audit-model-form.tsx";
import { AuditsTable } from "../ui/audits-table.tsx";
import { ControlsSection } from "../ui/controls-section.tsx";
import { CreditsSection } from "../ui/credits-form.tsx";
import { Loaded, Section, Updated } from "../ui/loaded.tsx";
import { MergesTable } from "../ui/merges-table.tsx";
import { OwnerHome } from "../ui/owner-home.tsx";
import { OwnerMergesTable } from "../ui/owner-merges-table.tsx";
import { ReleasesPanel } from "../ui/releases-panel.tsx";
import { SignIn } from "../ui/sign-in.tsx";

function createOwnerData() {
	const releases = { enabled: () => settings.releases().token !== "" };
	return {
		dashboard: createPolled(settings.coordinator, getDashboard),
		controls: createPolled(settings.coordinator, getControls),
		releases: createPolled(settings.releases, getReleaseState, releases),
		assistant: createPolled(settings.releases, getAssistant, releases),
		credits: createPolled(settings.releases, getCredits, releases),
		// Read once, for the project IDs the pause control offers: the spec is the coordinator's
		// costliest public answer, and the list changes only when a project is added.
		spec: createPolled(settings.coordinator, getSpec, { settled: () => true }),
	};
}

export type OwnerData = ReturnType<typeof createOwnerData>;

interface SectionProps {
	data: OwnerData;
	refresh: () => void;
}

/** What the release service answers, or why there is no way to ask it. */
function FromReleases<T>(props: { polled: Polled<T>; children: (value: () => T) => JSX.Element }) {
	return (
		<Show
			when={props.polled.enabled()}
			fallback={
				<p class="message">
					The coordinator has no token for the release service. Set{" "}
					<code>OPENWARE_RELEASE_TOKEN</code> in its settings, then sign in again.
				</p>
			}
		>
			<Loaded polled={props.polled}>{props.children}</Loaded>
		</Show>
	);
}

function Merges(props: SectionProps) {
	return (
		<Loaded polled={props.data.dashboard}>
			{(loaded) => (
				<>
					<Section id="merges" title="Miners' merges">
						<MergesTable merges={loaded().merges} onDone={props.refresh} />
					</Section>
					<Section id="audits" title="Security reviews of winners">
						<AuditsTable audits={loaded().audits} />
					</Section>
					<Section id="owner-merges" title="Owner merges">
						<OwnerMergesTable merges={loaded().owner_merges} />
					</Section>
				</>
			)}
		</Loaded>
	);
}

function Models(props: SectionProps) {
	return (
		<>
			<div class="columns">
				<Section id="audit-model" title="Security reviews">
					<Loaded polled={props.data.dashboard}>
						{(loaded) => <AuditModelSection saved={loaded().audit_model} onDone={props.refresh} />}
					</Loaded>
				</Section>
				<Section id="assistant" title="Assistant on openware.app">
					<FromReleases polled={props.data.assistant}>
						{(loaded) => <AssistantSection saved={loaded().assistant} onDone={props.refresh} />}
					</FromReleases>
				</Section>
			</div>
			<Section id="credits" title="Credits">
				<FromReleases polled={props.data.credits}>
					{(loaded) => <CreditsSection saved={loaded().credits} onDone={props.refresh} />}
				</FromReleases>
			</Section>
		</>
	);
}

function EmergencyControls(props: SectionProps) {
	const projects = () => {
		const loaded = props.data.spec.value();
		return loaded === null ? null : Object.keys(loaded.projects);
	};
	return (
		<>
			<p class="message">Each change is published in the ledger with its reason.</p>
			<Loaded polled={props.data.controls}>
				{(loaded) => (
					<ControlsSection controls={loaded()} projects={projects()} onDone={props.refresh} />
				)}
			</Loaded>
		</>
	);
}

function OwnerTabs(props: { section: OwnerSection; waiting: number }) {
	return (
		<nav class="tabs" aria-label="Owner sections">
			<For each={Object.entries(OWNER_SECTIONS) as [OwnerSection, string][]}>
				{([id, label]) => (
					<a href={ownerHref(id)} aria-current={props.section === id ? "page" : undefined}>
						{label}
						<Show when={id === "home" && props.waiting > 0}>
							{" "}
							<span class="tabs__count">
								{props.waiting}
								<span class="visually-hidden"> need attention</span>
							</span>
						</Show>
					</a>
				)}
			</For>
		</nav>
	);
}

function OwnerDesk(props: { section: OwnerSection }) {
	const data = createOwnerData();
	const polled = [data.dashboard, data.controls, data.releases, data.assistant, data.credits];
	const refresh = () => {
		for (const resource of polled) void resource.refresh();
	};
	const waiting = createMemo(() =>
		attention({
			dashboard: data.dashboard.value(),
			releases: data.releases.value(),
			assistant: data.assistant.value()?.assistant ?? null,
			controls: data.controls.value(),
		}),
	);
	return (
		<>
			<div class="owner-header">
				<h1>Owner</h1>
				<button type="button" onClick={settings.signOut}>
					Sign out
				</button>
			</div>
			<OwnerTabs section={props.section} waiting={waiting().filter((item) => item.urgent).length} />
			<Switch>
				<Match when={props.section === "home"}>
					<OwnerHome data={data} attention={waiting()} />
				</Match>
				<Match when={props.section === "merges"}>
					<Merges data={data} refresh={refresh} />
				</Match>
				<Match when={props.section === "releases"}>
					<FromReleases polled={data.releases}>
						{(state) => <ReleasesPanel state={state()} onDone={refresh} />}
					</FromReleases>
				</Match>
				<Match when={props.section === "ai"}>
					<Models data={data} refresh={refresh} />
				</Match>
				<Match when={props.section === "controls"}>
					<EmergencyControls data={data} refresh={refresh} />
				</Match>
			</Switch>
			<Updated polled={polled} />
		</>
	);
}

export function OwnerPage(props: { section: OwnerSection }) {
	return (
		<Show when={settings.signedIn()} fallback={<SignIn />}>
			<OwnerDesk section={props.section} />
		</Show>
	);
}
