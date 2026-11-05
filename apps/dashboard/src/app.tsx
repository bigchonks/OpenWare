import { type JSX, Show } from "solid-js";
import type { Dashboard } from "./api.ts";
import { settings } from "./settings.ts";
import { createSnapshot } from "./snapshot.ts";
import { ControlsSection } from "./ui/controls-section.tsx";
import { MergesTable } from "./ui/merges-table.tsx";
import { ReleasesPanel } from "./ui/releases-panel.tsx";
import { RoundsTable } from "./ui/rounds-table.tsx";
import { ScoresSection } from "./ui/scores-section.tsx";
import { SettingsForm } from "./ui/settings-form.tsx";
import { StatusBar } from "./ui/status-bar.tsx";

function Section(props: { id: string; title: string; children: JSX.Element }) {
	return (
		<section class="section" aria-labelledby={`${props.id}-heading`}>
			<h2 id={`${props.id}-heading`}>{props.title}</h2>
			{props.children}
		</section>
	);
}

function AdminData(props: {
	dashboard: Dashboard | null;
	error: string | null;
	children: (dashboard: () => Dashboard) => JSX.Element;
}) {
	return (
		<Show when={props.dashboard} fallback={<AdminFallback error={props.error} />}>
			{(dashboard) => props.children(dashboard)}
		</Show>
	);
}

function AdminFallback(props: { error: string | null }) {
	return (
		<Show
			when={props.error}
			fallback={
				<p class="message">
					{settings.token() === "" ? "Enter the admin token to see this section." : "Loading..."}
				</p>
			}
		>
			<p class="message message--error" role="alert">
				{props.error}
			</p>
		</Show>
	);
}

export function App() {
	const { snapshot, loading, refresh } = createSnapshot(settings.connection);
	const onDone = () => void refresh();
	const admin = () => snapshot().dashboard;
	const adminError = () => snapshot().adminError;

	return (
		<>
			<a class="skip-link" href="#content">
				Skip to content
			</a>
			<header class="header">
				<h1>Owner dashboard</h1>
				<SettingsForm />
			</header>
			<main id="content" class="main">
				<StatusBar
					baseUrl={settings.connection().baseUrl}
					updatedAt={snapshot().updatedAt}
					loading={loading()}
					error={snapshot().publicError}
					onRefresh={onDone}
				/>
				<Section id="merges" title="Merges">
					<AdminData dashboard={admin()} error={adminError()}>
						{(dashboard) => <MergesTable merges={dashboard().merges} onDone={onDone} />}
					</AdminData>
				</Section>
				<Section id="rounds" title="Round results">
					<AdminData dashboard={admin()} error={null}>
						{(dashboard) => <RoundsTable rounds={dashboard().rounds} />}
					</AdminData>
				</Section>
				<Section id="releases" title="Releases">
					<AdminData dashboard={admin()} error={null}>
						{(dashboard) => <ReleasesPanel releases={dashboard().releases} onDone={onDone} />}
					</AdminData>
				</Section>
				<Section id="scores" title="Miner scores and weights">
					<Show when={snapshot().scores} fallback={<p class="message">No score data.</p>}>
						{(scores) => <ScoresSection scores={scores()} />}
					</Show>
				</Section>
				<Section id="controls" title="Emergency controls">
					<Show when={snapshot().controls} fallback={<p class="message">No control data.</p>}>
						{(controls) => (
							<ControlsSection
								controls={controls()}
								canEdit={settings.token() !== ""}
								onDone={onDone}
							/>
						)}
					</Show>
				</Section>
			</main>
		</>
	);
}
