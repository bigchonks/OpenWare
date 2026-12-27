import { createMemo, For, type JSX, Show } from "solid-js";
import type { FeatureText, SpecBug, SpecText } from "../api.ts";
import { formatCount } from "../format.ts";
import { criterionName, featureName } from "../names.ts";
import type { Polled } from "../polled.ts";
import type { FeatureProgress } from "../progress.ts";
import { appHref } from "../router.ts";
import { Cell } from "./board.tsx";
import { CommandList, ControlTable } from "./interface-text.tsx";
import { Keyed } from "./keyed.tsx";
import { BugEntry, Scenario, Steps } from "./scenario.tsx";

function stateLabel(item: FeatureProgress): string {
	if (item.state === "complete") return "Complete";
	if (item.state === "ready") return "Ready to build";
	return `Waiting for ${item.waitingOn.map(featureName).join(", ")}`;
}

function FeatureLinks(props: { app: string; label: string; items: FeatureProgress[] }) {
	return (
		<Show when={props.items.length > 0}>
			<div class="feature-links">
				<h3>{props.label}</h3>
				<ul>
					<Keyed each={props.items} key={(item) => item.feature.id}>
						{(item) => (
							<li>
								<a class="chip" href={appHref(props.app, item().feature.id)}>
									<Cell item={item()} />
									{featureName(item().feature.id)}
								</a>
							</li>
						)}
					</Keyed>
				</ul>
			</div>
		</Show>
	);
}

function Disclosure(props: { title: string; children: JSX.Element }) {
	return (
		<details class="disclosure">
			<summary>{props.title}</summary>
			{props.children}
		</details>
	);
}

function InterfaceText(props: { text: FeatureText }) {
	return (
		<>
			<Show when={props.text.controls.length > 0}>
				<Disclosure title={formatCount(props.text.controls.length, "control")}>
					<ControlTable controls={props.text.controls} />
				</Disclosure>
			</Show>
			<Show when={props.text.commands.length > 0}>
				<Disclosure title={formatCount(props.text.commands.length, "command")}>
					<CommandList commands={props.text.commands} />
				</Disclosure>
			</Show>
		</>
	);
}

function Criteria(props: { item: FeatureProgress; text: FeatureText | undefined }) {
	const words = createMemo(() => new Map(props.text?.criteria.map((c) => [c.id, c])));
	return (
		<section aria-labelledby="criteria-heading">
			<h2 id="criteria-heading">
				Criteria{" "}
				<span class="count">
					{props.item.met} of {props.item.total} met
				</span>
			</h2>
			<ul class="scenarios">
				<Keyed each={props.item.feature.criteria} key={(criterion) => criterion.id}>
					{(criterion) => (
						<Scenario
							id={criterion().id}
							title={criterionName(props.item.feature.id, criterion().id)}
							state={criterion().met ? "met" : "open"}
						>
							<Show when={words().get(criterion().id)}>
								{(text) => <Steps given={text().given} when={text().when} then={text().then} />}
							</Show>
						</Scenario>
					)}
				</Keyed>
			</ul>
		</section>
	);
}

function FeatureHeading(props: { item: FeatureProgress }) {
	return (
		<>
			<h2 class="reader__title">{featureName(props.item.feature.id)}</h2>
			<p class="reader__summary">{props.item.feature.summary}.</p>
			<ul class="reader__facts">
				<li class={`state state--${props.item.state}`}>{stateLabel(props.item)}</li>
				<Show when={props.item.feature.value}>{(value) => <li>Worth {value()}</li>}</Show>
				<li>Priority {props.item.feature.priority}</li>
				<li>
					<code>{props.item.feature.id}</code>
				</li>
			</ul>
		</>
	);
}

function Neighbours(props: { app: string; features: FeatureProgress[]; id: string }) {
	const index = () => props.features.findIndex((item) => item.feature.id === props.id);
	const link = (item: FeatureProgress | undefined, label: string) => (
		<Show when={item} fallback={<span />}>
			{(found) => (
				<a href={appHref(props.app, found().feature.id)}>
					<span class="hint">{label}</span>
					{featureName(found().feature.id)}
				</a>
			)}
		</Show>
	);
	return (
		<nav class="neighbours" aria-label="Previous and next feature">
			{link(props.features[index() - 1], "Previous")}
			{link(props.features[index() + 1], "Next")}
		</nav>
	);
}

export function FeatureReader(props: {
	app: string;
	appName: string;
	item: FeatureProgress;
	features: FeatureProgress[];
	bugs: SpecBug[];
	text: Polled<SpecText>;
}) {
	const id = () => props.item.feature.id;
	const text = () => props.text.value()?.features[id()];
	const buildsOn = () =>
		props.features.filter((item) => props.item.feature.depends_on.includes(item.feature.id));
	const unlocks = () => props.features.filter((item) => item.feature.depends_on.includes(id()));
	return (
		<>
			<a class="reader__back" href={appHref(props.app)}>
				All {props.appName} features
			</a>
			<FeatureHeading item={props.item} />
			<Show when={props.text.error()}>
				<p class="message message--error" role="alert">
					{props.text.error()}
				</p>
			</Show>
			<FeatureLinks app={props.app} label="Builds on" items={buildsOn()} />
			<FeatureLinks app={props.app} label="Opens the way to" items={unlocks()} />
			<Show when={props.bugs.length > 0}>
				<section aria-labelledby="feature-bugs-heading">
					<h2 id="feature-bugs-heading">Bugs</h2>
					<ul class="scenarios">
						<For each={props.bugs}>{(bug) => <BugEntry bug={bug} />}</For>
					</ul>
				</section>
			</Show>
			<Criteria item={props.item} text={text()} />
			<Show when={text()}>{(loaded) => <InterfaceText text={loaded()} />}</Show>
			<Neighbours app={props.app} features={props.features} id={id()} />
		</>
	);
}
