import { Show } from "solid-js";
import { getControls, getDashboard, getSpec } from "../api.ts";
import { createPolled } from "../polled.ts";
import { getAssistant, getCredits, getReleaseState } from "../release-api.ts";
import { settings } from "../settings.ts";
import { AssistantSection } from "../ui/assistant-form.tsx";
import { AuditModelSection } from "../ui/audit-model-form.tsx";
import { AuditsTable } from "../ui/audits-table.tsx";
import { ControlsSection } from "../ui/controls-section.tsx";
import { CreditsSection } from "../ui/credits-form.tsx";
import { Loaded, Section, Updated } from "../ui/loaded.tsx";
import { MergesTable } from "../ui/merges-table.tsx";
import { OwnerMergesTable } from "../ui/owner-merges-table.tsx";
import { ReleasesPanel } from "../ui/releases-panel.tsx";
import { RoundsTable } from "../ui/rounds-table.tsx";
import { SettingsForm } from "../ui/settings-form.tsx";

function NeedsToken(props: {
	token: string;
	service: string;
	children: import("solid-js").JSX.Element;
}) {
	return (
		<Show
			when={props.token !== ""}
			fallback={<p class="message">Enter the {props.service} token to see this section.</p>}
		>
			{props.children}
		</Show>
	);
}

export function OwnerPage() {
	const dashboard = createPolled(settings.coordinator, getDashboard, {
		enabled: () => settings.coordinator().token !== "",
	});
	const controls = createPolled(settings.coordinator, getControls);
	const releases = createPolled(settings.releases, getReleaseState, {
		enabled: () => settings.releases().token !== "",
	});
	const assistant = createPolled(settings.releases, getAssistant, {
		enabled: () => settings.releases().token !== "",
	});
	const credits = createPolled(settings.releases, getCredits, {
		enabled: () => settings.releases().token !== "",
	});
	// Read once, for the project IDs the pause control offers: the spec is the coordinator's
	// costliest public answer, and the list changes only when a project is added.
	const spec = createPolled(settings.coordinator, getSpec, { settled: () => true });
	const projects = () => {
		const loaded = spec.value();
		return loaded === null ? null : Object.keys(loaded.projects);
	};
	const refresh = () => {
		void dashboard.refresh();
		void controls.refresh();
		void releases.refresh();
		void assistant.refresh();
		void credits.refresh();
	};
	return (
		<>
			<h1>Owner</h1>
			<SettingsForm />
			<Updated polled={[dashboard, controls, releases, assistant, credits]} />
			<Section id="merges" title="Merges">
				<NeedsToken token={settings.coordinator().token} service="coordinator admin">
					<Loaded polled={dashboard}>
						{(loaded) => <MergesTable merges={loaded().merges} onDone={refresh} />}
					</Loaded>
				</NeedsToken>
			</Section>
			<Section id="owner-merges" title="Owner merges">
				<NeedsToken token={settings.coordinator().token} service="coordinator admin">
					<Loaded polled={dashboard}>
						{(loaded) => <OwnerMergesTable merges={loaded().owner_merges} />}
					</Loaded>
				</NeedsToken>
			</Section>
			<Section id="audits" title="Security review">
				<NeedsToken token={settings.coordinator().token} service="coordinator admin">
					<Loaded polled={dashboard}>{(loaded) => <AuditsTable audits={loaded().audits} />}</Loaded>
				</NeedsToken>
			</Section>
			<Section id="audit-model" title="AI model">
				<NeedsToken token={settings.coordinator().token} service="coordinator admin">
					<Loaded polled={dashboard}>
						{(loaded) => <AuditModelSection saved={loaded().audit_model} onDone={refresh} />}
					</Loaded>
				</NeedsToken>
			</Section>
			<Section id="assistant" title="Assistant on openware.app">
				<NeedsToken token={settings.releases().token} service="release service">
					<Loaded polled={assistant}>
						{(loaded) => <AssistantSection saved={loaded().assistant} onDone={refresh} />}
					</Loaded>
				</NeedsToken>
			</Section>
			<Section id="credits" title="Credits">
				<NeedsToken token={settings.releases().token} service="release service">
					<Loaded polled={credits}>
						{(loaded) => <CreditsSection saved={loaded().credits} onDone={refresh} />}
					</Loaded>
				</NeedsToken>
			</Section>
			<Section id="owner-rounds" title="Round results">
				<NeedsToken token={settings.coordinator().token} service="coordinator admin">
					<Loaded polled={dashboard}>{(loaded) => <RoundsTable rounds={loaded().rounds} />}</Loaded>
				</NeedsToken>
			</Section>
			<Section id="controls" title="Emergency controls">
				<Loaded polled={controls}>
					{(loaded) => (
						<ControlsSection
							controls={loaded()}
							projects={projects()}
							canEdit={settings.coordinator().token !== ""}
							onDone={refresh}
						/>
					)}
				</Loaded>
			</Section>
			<Section id="releases" title="Releases">
				<NeedsToken token={settings.releases().token} service="release service">
					<Loaded polled={releases}>
						{(state) => <ReleasesPanel state={state()} onDone={refresh} />}
					</Loaded>
				</NeedsToken>
			</Section>
		</>
	);
}
