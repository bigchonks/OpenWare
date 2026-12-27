import { type JSX, Show } from "solid-js";
import type { Attention } from "../attention.ts";
import { formatCount, formatUtc } from "../format.ts";
import { appName } from "../names.ts";
import type { OwnerData } from "../pages/owner-page.tsx";
import { type OwnerSection, ownerHref } from "../router.ts";
import { Keyed } from "./keyed.tsx";
import { Section } from "./loaded.tsx";
import { nextPromotion } from "./releases-panel.tsx";

function AttentionList(props: { items: Attention[]; loading: boolean }) {
	return (
		<Show
			when={props.items.length > 0}
			fallback={
				<p class="message">{props.loading ? "Loading..." : "Nothing needs your attention."}</p>
			}
		>
			<ul class="rows">
				<Keyed each={props.items} key={(item) => item.title}>
					{(item) => (
						<li>
							<span
								class="attention-dot"
								classList={{ "attention-dot--urgent": item().urgent }}
								aria-hidden="true"
							/>
							<div>
								<a href={ownerHref(item().section)}>{item().title}</a>
								<p class="hint">{item().detail}</p>
							</div>
						</li>
					)}
				</Keyed>
			</ul>
		</Show>
	);
}

function Glance(props: { title: string; section: OwnerSection; children: JSX.Element }) {
	return (
		<li>
			<h3>
				<a href={ownerHref(props.section)}>{props.title}</a>
			</h3>
			{props.children}
		</li>
	);
}

export function OwnerHome(props: { data: OwnerData; attention: Attention[] }) {
	const releases = () => props.data.releases.value();
	const merges = () => props.data.dashboard.value()?.owner_merges;
	const assistant = () => props.data.assistant.value()?.assistant;
	const loading = () => props.data.dashboard.value() === null;
	return (
		<>
			<Section id="attention" title="Needs attention">
				<AttentionList items={props.attention} loading={loading()} />
			</Section>
			<Section id="glance" title="At a glance">
				<ul class="glance">
					<Show when={releases()}>
						{(state) => (
							<>
								<Glance title="Production" section="releases">
									<p>
										{state().environments.production.current
											? `Released ${formatUtc(state().environments.production.current?.created_at ?? "")}`
											: "No release yet"}
									</p>
								</Glance>
								<Glance title="Staging" section="releases">
									<p>
										{formatCount(Object.keys(state().reviews).length, "build")} new to production
									</p>
									<p class="hint">{nextPromotion(state().schedule)}</p>
								</Glance>
							</>
						)}
					</Show>
					<Show when={merges()?.[0]}>
						{(newest) => (
							<Glance title="Newest owner merge" section="merges">
								<p>
									{appName(newest().project, undefined)}, {newest().status}
								</p>
								<p class="hint">{formatUtc(newest().created_at)}</p>
							</Glance>
						)}
					</Show>
					<Show when={props.data.dashboard.value()?.audit_model.model}>
						{(model) => (
							<Glance title="Security review model" section="ai">
								<p>{model()}</p>
							</Glance>
						)}
					</Show>
					<Show when={assistant()?.configured && assistant()?.model}>
						{(model) => (
							<Glance title="Assistant model" section="ai">
								<p>{model()}</p>
							</Glance>
						)}
					</Show>
				</ul>
			</Section>
		</>
	);
}
