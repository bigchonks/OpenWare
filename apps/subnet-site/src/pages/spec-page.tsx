import { createMemo, Show } from "solid-js";
import { getSpec, type SpecProject } from "../api.ts";
import { formatCount, formatShare, shortCommit } from "../format.ts";
import { appName } from "../names.ts";
import { createPolled } from "../polled.ts";
import { appProgress } from "../progress.ts";
import { appHref } from "../router.ts";
import { settings } from "../settings.ts";
import { AppTile } from "../ui/app-tile.tsx";
import { Board } from "../ui/board.tsx";
import { Keyed } from "../ui/keyed.tsx";
import { Loaded, Updated } from "../ui/loaded.tsx";

function AppRow(props: { id: string; project: SpecProject }) {
	const progress = createMemo(() => appProgress(props.project));
	const name = () => appName(props.id, props.project);
	return (
		<li class="app-row">
			<AppTile id={props.id} name={name()} size="large" percent={progress().percent} />
			<div class="app-row__about">
				<h2>
					<a href={appHref(props.id)}>{name()}</a>
				</h2>
				<p>{props.project.description}</p>
			</div>
			<p class="percent">
				{progress().percent}%<span class="percent__label"> complete</span>
			</p>
			<Board app={props.id} features={progress().features} />
			<ul class="app-row__facts">
				<li>
					{progress().complete} of {formatCount(progress().features.length, "feature")} complete
				</li>
				<li>
					{progress().met} of {formatCount(progress().total, "criterion", "criteria")} met
				</li>
				<Show when={progress().openBugs > 0}>
					<li>{formatCount(progress().openBugs, "open bug")}</li>
				</Show>
				<li>{formatShare(props.project.emission_share)}</li>
				<Show when={props.project.paused}>
					<li>Merges are paused</li>
				</Show>
			</ul>
		</li>
	);
}

export function SpecPage() {
	const spec = createPolled(settings.coordinator, getSpec);
	return (
		<>
			<div class="intro">
				<h1>Spec</h1>
				<p>
					What each app has to do, and how much of it is built. Every square is a feature: filled as
					merged work meets its criteria, tinted when it is ready to build.
				</p>
			</div>
			<Loaded polled={spec}>
				{(loaded) => (
					<>
						<ul class="app-list">
							<Keyed each={Object.entries(loaded().projects)} key={([id]) => id}>
								{(entry) => <AppRow id={entry()[0]} project={entry()[1]} />}
							</Keyed>
						</ul>
						<p class="hint">
							As of main <code>{shortCommit(loaded().main_commit)}</code>.
						</p>
					</>
				)}
			</Loaded>
			<Updated polled={spec} />
		</>
	);
}
