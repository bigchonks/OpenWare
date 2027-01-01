import { createEffect, createMemo, on, Show } from "solid-js";
import { getSpec, getSpecText, type SpecBug, type SpecProject, type SpecText } from "../api.ts";
import { tileStyle } from "../app-tile.ts";
import { formatCount, formatShare } from "../format.ts";
import { appName } from "../names.ts";
import { createPolled, type Polled } from "../polled.ts";
import { type AppProgress, appProgress } from "../progress.ts";
import { appHref, href } from "../router.ts";
import { settings } from "../settings.ts";
import { AppTile } from "../ui/app-tile.tsx";
import { BoardMap } from "../ui/board.tsx";
import { FeatureList } from "../ui/feature-list.tsx";
import { FeatureReader } from "../ui/feature-reader.tsx";
import { Keyed } from "../ui/keyed.tsx";
import { Loaded, Updated } from "../ui/loaded.tsx";
import { BugEntry } from "../ui/scenario.tsx";

function AppHeader(props: {
	id: string;
	project: SpecProject;
	progress: AppProgress;
	feature: string | null;
}) {
	const name = () => appName(props.id, props.project);
	return (
		<header class="app-header">
			<AppTile id={props.id} name={name()} size="large" percent={props.progress.percent} />
			<div class="app-row__about">
				<h1>
					<a href={appHref(props.id)}>{name()}</a>
				</h1>
				<p>{props.project.description}</p>
			</div>
			<p class="percent">
				{props.progress.percent}%<span class="percent__label"> complete</span>
			</p>
			<BoardMap app={props.id} features={props.progress.features} current={props.feature} />
			<ul class="app-row__facts">
				<li>
					{props.progress.complete} of {formatCount(props.progress.features.length, "feature")}{" "}
					complete
				</li>
				<li>
					{props.progress.met} of {formatCount(props.progress.total, "criterion", "criteria")} met
				</li>
				<li>{formatShare(props.project.emission_share)}</li>
				<Show when={props.project.paused}>
					<li>Merges are paused</li>
				</Show>
			</ul>
		</header>
	);
}

/** What the reading pane shows while no feature is chosen: the app as a whole, and its bugs. */
function AboutApp(props: { name: string; text: Polled<SpecText>; bugs: SpecBug[] }) {
	return (
		<>
			<Show when={props.bugs.length > 0}>
				<section aria-labelledby="bugs-heading">
					<h2 id="bugs-heading">Bugs</h2>
					<ul class="scenarios">
						<Keyed each={props.bugs} key={(bug) => bug.id}>
							{(bug) => <BugEntry bug={bug()} />}
						</Keyed>
					</ul>
				</section>
			</Show>
			<section aria-labelledby="interface-heading">
				<h2 id="interface-heading">How {props.name} fits together</h2>
				<p class="hint">Every feature follows these rules.</p>
				<Loaded polled={props.text}>
					{(text) => (
						<ul class="rules">
							<Keyed each={text().interface} key={(line) => line}>
								{(line) => <li>{line()}</li>}
							</Keyed>
						</ul>
					)}
				</Loaded>
			</section>
		</>
	);
}

function AppSpec(props: {
	id: string;
	project: SpecProject;
	feature: string | null;
	text: Polled<SpecText>;
}) {
	const progress = createMemo(() => appProgress(props.project));
	const chosen = createMemo(() =>
		progress().features.find((item) => item.feature.id === props.feature),
	);
	let reader: HTMLElement | undefined;
	// Choosing a feature keeps the list and the board where they are; only a pane that is out of
	// sight, as on a phone, is scrolled to.
	createEffect(
		on(
			() => props.feature,
			() => {
				if (reader === undefined) return;
				reader.focus({ preventScroll: true });
				const { top } = reader.getBoundingClientRect();
				if (top < 0 || top > window.innerHeight / 2) reader.scrollIntoView();
			},
			{ defer: true },
		),
	);
	return (
		<div
			class="app-spec"
			classList={{ "app-spec--reading": props.feature !== null }}
			style={tileStyle(props.id)}
		>
			<AppHeader
				id={props.id}
				project={props.project}
				progress={progress()}
				feature={props.feature}
			/>
			<FeatureList
				app={props.id}
				features={progress().features}
				text={props.text.value()}
				current={props.feature}
			/>
			<article class="reader" tabindex="-1" ref={reader}>
				<Show
					when={chosen()}
					fallback={
						<Show
							when={props.feature === null}
							fallback={
								<p>
									This app has no feature <code>{props.feature}</code>.{" "}
									<a href={appHref(props.id)}>All features</a>
								</p>
							}
						>
							<AboutApp
								name={appName(props.id, props.project)}
								text={props.text}
								bugs={props.project.bugs}
							/>
						</Show>
					}
				>
					{(item) => (
						<FeatureReader
							app={props.id}
							appName={appName(props.id, props.project)}
							item={item()}
							features={progress().features}
							bugs={props.project.bugs.filter((bug) => bug.feature === item().feature.id)}
							text={props.text}
						/>
					)}
				</Show>
			</article>
		</div>
	);
}

export function AppPage(props: { id: string; feature: string | null }) {
	const spec = createPolled(settings.coordinator, getSpec);
	const project = createMemo(() => spec.value()?.projects[props.id]);
	const commit = createMemo(() =>
		project() === undefined ? null : (spec.value()?.main_commit ?? null),
	);
	const text = createPolled(
		settings.coordinator,
		(connection) => getSpecText(connection, props.id),
		{
			key: commit,
			enabled: () => commit() !== null,
			keepValueAcrossKeys: true,
			settled: () => true,
		},
	);
	return (
		<>
			<Loaded polled={spec}>
				{() => (
					<Show
						when={project()}
						fallback={
							<p>
								There is no app <code>{props.id}</code>. <a href={href("spec")}>All apps</a>
							</p>
						}
					>
						{(found) => (
							<AppSpec id={props.id} project={found()} feature={props.feature} text={text} />
						)}
					</Show>
				)}
			</Loaded>
			<Updated polled={spec} />
		</>
	);
}
