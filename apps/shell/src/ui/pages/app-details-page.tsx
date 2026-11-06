import type { Capability } from "@suite/tool-sdk";
import { type Component, For, Show } from "solid-js";
import { Dynamic } from "solid-js/web";
import { CAPABILITY_TEXT } from "../../capabilities.ts";
import { formatDate } from "../../format.ts";
import { releases, type ShellTool } from "../../releases.ts";
import { PrivacyBadge } from "../app-card.tsx";
import { AppTile } from "../app-tile.tsx";
import {
	AlertIcon,
	ArrowRightIcon,
	BoltIcon,
	ChevronRightIcon,
	CloudIcon,
	DeviceIcon,
	DownloadIcon,
	FileIcon,
	type IconProps,
	InfoIcon,
	ShareIcon,
	ShieldIcon,
	ThemeIcon,
	UserIcon,
} from "../icons.tsx";
import { Link } from "../link.tsx";

const CAPABILITY_ICON: Record<Capability, Component<IconProps>> = {
	"files.open": FileIcon,
	"files.save": DownloadIcon,
	"storage.scratch": DeviceIcon,
	"render.submit": BoltIcon,
	"ui.theme": ThemeIcon,
	"ui.toast": InfoIcon,
	"ui.dialog": AlertIcon,
	"telemetry.event": ShareIcon,
	"user.current": UserIcon,
	"entitlements.check": UserIcon,
	"cloud.list": CloudIcon,
	"cloud.open": CloudIcon,
	"cloud.save": CloudIcon,
};

/** Capabilities in one fixed order, so every details page lists them the same way. */
const CAPABILITY_ORDER = Object.keys(CAPABILITY_TEXT) as Capability[];

function AppHeader(props: { tool: ShellTool }) {
	return (
		<header class="app-details__header">
			<AppTile
				name={props.tool.name}
				project={props.tool.project}
				size="large"
				class="app-details__tile"
			/>
			<div class="app-details__intro">
				<h1 id="app-details-heading">{props.tool.name}</h1>
				<Show
					when={props.tool.description !== ""}
					fallback={<p class="lead app-details__lead--empty">No description yet.</p>}
				>
					<p class="lead">{props.tool.description}</p>
				</Show>
				<div class="app-details__actions">
					<Link href={`/t/${props.tool.id}`} class="button button--primary button--large">
						Open {props.tool.name}
						<ArrowRightIcon />
					</Link>
					<PrivacyBadge tool={props.tool} />
				</div>
			</div>
		</header>
	);
}

function Capabilities(props: { tool: ShellTool }) {
	const listed = () =>
		CAPABILITY_ORDER.filter((capability) => props.tool.capabilities.includes(capability));
	return (
		<section class="app-details__capabilities" aria-labelledby="app-capabilities-heading">
			<h2 id="app-capabilities-heading">What it can do</h2>
			<Show
				when={listed().length > 0}
				fallback={<p class="muted">It uses nothing outside its own page.</p>}
			>
				<ul class="capability-list">
					<For each={listed()}>
						{(capability) => (
							<li>
								<span class="capability-list__icon">
									<Dynamic component={CAPABILITY_ICON[capability]} size={18} />
								</span>
								{CAPABILITY_TEXT[capability]}
							</li>
						)}
					</For>
				</ul>
			</Show>
		</section>
	);
}

function PrivacyNote(props: { tool: ShellTool }) {
	const local = () =>
		!props.tool.capabilities.some(
			(capability) => capability.startsWith("cloud.") || capability === "render.submit",
		);
	return (
		<section class="card app-details__card" aria-labelledby="app-privacy-heading">
			<h2 id="app-privacy-heading" class="app-details__card-title">
				<ShieldIcon />
				Privacy
			</h2>
			<Show
				when={local()}
				fallback={
					<p>Files you open stay in your browser, except where “What it can do” says otherwise.</p>
				}
			>
				<p>
					{props.tool.name} works on this device. Files you open are processed in your browser and
					are not uploaded.
				</p>
			</Show>
			<p class="muted">Suite lets {props.tool.name} use only the features listed on this page.</p>
		</section>
	);
}

function VersionFacts(props: { tool: ShellTool }) {
	return (
		<section class="card app-details__card" aria-labelledby="app-version-heading">
			<h2 id="app-version-heading" class="app-details__card-title">
				<InfoIcon />
				Version
			</h2>
			<dl class="facts facts--muted">
				<dt>Build</dt>
				<dd>
					<code>{props.tool.build.slice(0, 12)}</code>
				</dd>
				<dt>Source commit</dt>
				<dd>
					<code>{props.tool.commit.slice(0, 12)}</code>
				</dd>
				<Show when={releases.release()}>
					{(release) => (
						<>
							<dt>Release date</dt>
							<dd>{formatDate(release().created_at)}</dd>
						</>
					)}
				</Show>
			</dl>
		</section>
	);
}

/** An app's details page at /apps/<id>. */
export function AppDetailsPage(props: { tool: ShellTool }) {
	return (
		<article class="page app-details" aria-labelledby="app-details-heading">
			<nav class="breadcrumb" aria-label="Breadcrumb">
				<ol class="breadcrumb__list">
					<li>
						<Link href="/apps">Apps</Link>
						<ChevronRightIcon size={14} />
					</li>
					<li aria-current="page">{props.tool.name}</li>
				</ol>
			</nav>
			<AppHeader tool={props.tool} />
			<div class="app-details__body">
				<Capabilities tool={props.tool} />
				<div class="app-details__aside">
					<PrivacyNote tool={props.tool} />
					<VersionFacts tool={props.tool} />
				</div>
			</div>
		</article>
	);
}
