import { createMemo, createSignal, Index, onCleanup, Show } from "solid-js";
import { type Activity, mergeActivity } from "../activity.ts";
import {
	type CurrentRound,
	getCurrentRound,
	getInfo,
	getSpec,
	type Info,
	type Spec,
} from "../api.ts";
import { tileStyle } from "../app-tile.ts";
import { formatCount, formatCountdown, formatShare, formatUtc, shortCommit } from "../format.ts";
import { createLedgerPages } from "../ledger.ts";
import { appName, featureName } from "../names.ts";
import { createPolled } from "../polled.ts";
import { appProgress, nextPicks } from "../progress.ts";
import { appHref, href } from "../router.ts";
import { settings } from "../settings.ts";
import { AppTile } from "../ui/app-tile.tsx";
import { Cell } from "../ui/board.tsx";
import { Hotkey } from "../ui/hotkey.tsx";
import { Keyed } from "../ui/keyed.tsx";
import { Loaded, Section, Updated } from "../ui/loaded.tsx";

const ROUND_CELLS = 24;
const PICKS = 6;
const MERGES = 6;

/** When a closed round's successor opens: once its testing and merging are nearly done. */
const nextRound = (opensAt: string | null | undefined) =>
	opensAt
		? `The next round opens about ${formatUtc(opensAt)}`
		: "The next round opens once this one is tested";

function RoundClock(props: { round: CurrentRound }) {
	const [now, setNow] = createSignal(Date.now());
	const timer = setInterval(() => setNow(Date.now()), 1000);
	onCleanup(() => clearInterval(timer));
	const left = () => (Date.parse(props.round.closes_at) - now()) / 1000;
	const elapsed = () => 1 - Math.max(0, left()) / props.round.length_seconds;
	const sent = () => Object.values(props.round.miners).reduce((sum, count) => sum + count, 0);
	const cells = () =>
		Array.from({ length: ROUND_CELLS }, (_, index) => index < elapsed() * ROUND_CELLS);
	return (
		<section class="round-clock" aria-labelledby="round-heading">
			<h2 id="round-heading">
				<a href={href(`rounds/${props.round.number}`)}>Round {props.round.number}</a>
			</h2>
			<p class="round-clock__time">
				<Show when={left() > 0} fallback="Testing">
					{formatCountdown(left())}
					<span class="percent__label"> left</span>
				</Show>
			</p>
			<div class="round-clock__cells" aria-hidden="true">
				<Index each={cells()}>
					{(passed) => <span classList={{ "round-clock__cell--passed": passed() }} />}
				</Index>
			</div>
			<p class="hint">
				<Show when={left() > 0} fallback={nextRound(props.round.next_opens_at)}>
					Closes {formatUtc(props.round.closes_at)}
				</Show>
			</p>
			<p class="hint">
				{sent()} {sent() === 1 ? "submission" : "submissions"} so far, up to{" "}
				{props.round.miners_per_project} for each app
			</p>
		</section>
	);
}

function AppsSummary(props: { spec: Spec }) {
	return (
		<ul class="app-summary">
			<Keyed each={Object.entries(props.spec.projects)} key={([id]) => id}>
				{(entry) => {
					const progress = createMemo(() => appProgress(entry()[1]));
					const name = () => appName(entry()[0], entry()[1]);
					return (
						<li style={tileStyle(entry()[0])}>
							<AppTile id={entry()[0]} name={name()} />
							<a href={appHref(entry()[0])}>{name()}</a>
							<span class="hint">
								{entry()[1].paused ? "Paused" : formatShare(entry()[1].emission_share)}
							</span>
							<span class="app-summary__percent">{progress().percent}%</span>
							<span class="meter" aria-hidden="true">
								<span style={{ "inline-size": `${progress().percent}%` }} />
							</span>
						</li>
					);
				}}
			</Keyed>
		</ul>
	);
}

function Picks(props: { spec: Spec }) {
	const picks = createMemo(() => nextPicks(props.spec, PICKS));
	return (
		<Show when={picks().length > 0} fallback={<p>No feature is ready to build.</p>}>
			<ul class="rows">
				<Keyed each={picks()} key={(pick) => pick.feature.id}>
					{(pick) => (
						<li style={tileStyle(pick().app)}>
							<Cell item={pick()} />
							<div>
								<a href={appHref(pick().app, pick().feature.id)}>
									{featureName(pick().feature.id)}
								</a>
								<p class="hint">{pick().feature.summary}</p>
							</div>
							<p class="rows__end">
								<Show when={pick().feature.value}>{(value) => <>Worth {value()}</>}</Show>
								<span class="hint">
									{appName(pick().app, props.spec.projects[pick().app])}, {pick().met} of{" "}
									{pick().total} met
								</span>
							</p>
						</li>
					)}
				</Keyed>
			</ul>
		</Show>
	);
}

const LISTED = 2;

/** What a merge brought: its first features by name and how many more, or the bugs it fixed. */
export function mergeTitle(merge: Activity): string {
	const names = merge.features.slice(0, LISTED).map((feature) => feature.name);
	const more = merge.features.length - names.length;
	if (names.length === 0)
		return merge.bugs > 0 ? `${formatCount(merge.bugs, "bug")} fixed` : "Other changes";
	return more > 0 ? `${names.join(", ")} and ${more} more` : names.join(" and ");
}

function MergeRow(props: { merge: Activity; spec: Spec | null }) {
	const name = () => appName(props.merge.app, props.spec?.projects[props.merge.app]);
	const first = () => props.merge.features[0]?.id;
	return (
		<li>
			<AppTile id={props.merge.app} name={name()} />
			<div>
				<a href={appHref(props.merge.app, first())}>{mergeTitle(props.merge)}</a>
				<p class="hint">
					{name()}, {formatCount(props.merge.criteria, "criterion", "criteria")} met
				</p>
			</div>
			<p class="rows__end">
				<Show when={props.merge.hotkey} fallback="Owner">
					<Hotkey hotkey={props.merge.hotkey} />
				</Show>
				<a class="hint" href={href(`rounds/${props.merge.round}`)}>
					Round {props.merge.round}
				</a>
			</p>
		</li>
	);
}

function Network(props: { info: Info }) {
	return (
		<dl class="facts">
			<dt>Network</dt>
			<dd>Subnet {props.info.netuid}</dd>
			<dt>Ledger signer</dt>
			<dd>
				<code>{props.info.coordinator_hotkey}</code>
			</dd>
			<dt>Main</dt>
			<dd>
				<code>{shortCommit(props.info.main_commit)}</code>
			</dd>
			<dt>API</dt>
			<dd>
				<code>{settings.coordinator().baseUrl}</code>, version {props.info.version}
			</dd>
		</dl>
	);
}

export function OverviewPage() {
	const info = createPolled(settings.coordinator, getInfo);
	const round = createPolled(settings.coordinator, getCurrentRound);
	const spec = createPolled(settings.coordinator, getSpec);
	const loadPage = createLedgerPages();
	const ledger = createPolled(settings.coordinator, (connection) => loadPage(connection, 0));
	return (
		<>
			<div class="hero">
				<div class="intro">
					<h1>Miners build Openware’s apps, one feature at a time</h1>
					<p>
						Pick a feature from the spec, build it and submit it. In every round the best submission
						for each app is merged, and its features go live.
					</p>
				</div>
				<Loaded polled={round}>{(current) => <RoundClock round={current()} />}</Loaded>
			</div>
			<Section id="projects" title="Apps">
				<Loaded polled={spec}>{(loaded) => <AppsSummary spec={loaded()} />}</Loaded>
			</Section>
			<div class="columns">
				<Section id="picks" title="Ready to build">
					<p class="hint">Worth is what completing a feature adds to a submission.</p>
					<Loaded polled={spec}>{(loaded) => <Picks spec={loaded()} />}</Loaded>
				</Section>
				<Section id="merges" title="Latest merges">
					<Loaded polled={ledger}>
						{(page) => (
							<Show
								when={mergeActivity(page().records).length > 0}
								fallback={<p>No merges in the newest ledger records.</p>}
							>
								<ul class="rows">
									<Keyed
										each={mergeActivity(page().records).slice(0, MERGES)}
										key={(merge) => merge.seq}
									>
										{(merge) => <MergeRow merge={merge()} spec={spec.value()} />}
									</Keyed>
								</ul>
							</Show>
						)}
					</Loaded>
				</Section>
			</div>
			<Section id="coordinator" title="Network">
				<Loaded polled={info}>{(loaded) => <Network info={loaded()} />}</Loaded>
			</Section>
			<Updated polled={[round, spec, ledger, info]} />
		</>
	);
}
