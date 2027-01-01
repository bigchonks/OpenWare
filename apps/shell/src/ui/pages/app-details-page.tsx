import type { VersionChanges } from "@openware/platform/manifest";
import type { Capability } from "@openware/tool-sdk";
import { type Component, createResource, For, Match, Show, Switch } from "solid-js";
import { Dynamic } from "solid-js/web";
import { tileColours } from "../../app-tile.ts";
import { CAPABILITY_TEXT } from "../../capabilities.ts";
import { changeCount, changeGroups } from "../../changes.ts";
import {
	archName,
	downloadFor,
	hasDesktopVersion,
	isDesktop,
	SYSTEM_NAMES,
	systemList,
	visitorSystem,
} from "../../downloads.ts";
import { formatBytes, formatDate, formatDay } from "../../format.ts";
import { OPENWARE_APP_ID, releases, type ShellDownload, type ShellTool } from "../../releases.ts";
import { percentOf, readProgress } from "../../services/progress.ts";
import { keepsWork } from "../../services/sessions.ts";
import {
	DesktopBadge,
	DesktopVersionBadge,
	fallbackDescription,
	PrivacyBadge,
} from "../app-card.tsx";
import { AppTile, StageNote } from "../app-tile.tsx";
import {
	AlertIcon,
	ArrowRightIcon,
	BoltIcon,
	CheckIcon,
	ChevronRightIcon,
	CloudIcon,
	DeviceIcon,
	DownloadIcon,
	FileIcon,
	HandoffIcon,
	type IconProps,
	InfoIcon,
	MicrophoneIcon,
	PaletteIcon,
	PrinterIcon,
	ShareIcon,
	ShieldIcon,
	SidebarIcon,
	UserIcon,
} from "../icons.tsx";
import { Link } from "../link.tsx";
import { OpenwareHint } from "../openware-download.tsx";

const CAPABILITY_ICON: Record<Capability, Component<IconProps>> = {
	"files.open": FileIcon,
	"files.save": DownloadIcon,
	"files.send": HandoffIcon,
	"files.print": PrinterIcon,
	"audio.record": MicrophoneIcon,
	"storage.scratch": DeviceIcon,
	"render.submit": BoltIcon,
	"ui.theme": PaletteIcon,
	"ui.toast": InfoIcon,
	"ui.dialog": AlertIcon,
	"telemetry.event": ShareIcon,
	"user.current": UserIcon,
	"entitlements.check": UserIcon,
	"cloud.list": CloudIcon,
	"cloud.open": CloudIcon,
	"cloud.save": CloudIcon,
	"session.state": SidebarIcon,
	"session.live": ShareIcon,
};

/** Capabilities in one fixed order, so every details page lists them the same way. */
const CAPABILITY_ORDER = Object.keys(CAPABILITY_TEXT) as Capability[];

function AppHeader(props: { tool: ShellTool }) {
	const hue = () => ({ "--app-hue": tileColours(props.tool.project).letters });
	return (
		<header class="app-details__header" style={hue()}>
			<AppTile
				name={props.tool.name}
				project={props.tool.project}
				size="large"
				class="app-details__tile"
			/>
			<div class="app-details__intro">
				<h1 id="app-details-heading">{props.tool.name}</h1>
				<StageNote project={props.tool.project} />
				<p class="lead">
					{props.tool.description === "" ? fallbackDescription(props.tool) : props.tool.description}
				</p>
				<Show when={isDesktop(props.tool)} fallback={<OpenActions tool={props.tool} />}>
					<DownloadActions tool={props.tool} />
				</Show>
			</div>
		</header>
	);
}

const downloadFacts = (download: ShellDownload) =>
	`${archName(download.arch)}, ${formatBytes(download.size)}`;

/**
 * Opening the app in the browser, which is the page's first action. An app with a desktop
 * version offers the download for the visitor's system beside it.
 */
function OpenActions(props: { tool: ShellTool }) {
	const own = () =>
		hasDesktopVersion(props.tool) ? downloadFor(props.tool, visitorSystem()) : undefined;
	return (
		<div class="app-details__actions">
			<Link href={`/t/${props.tool.id}`} class="button button--primary button--large">
				Open {props.tool.name}
				<ArrowRightIcon />
			</Link>
			<Show when={own()}>
				{(download) => (
					<a href={download().url} class="button button--secondary button--large" download="">
						<DownloadIcon />
						Download for {SYSTEM_NAMES[download().os]}
					</a>
				)}
			</Show>
			<PrivacyBadge tool={props.tool} />
			<Show when={hasDesktopVersion(props.tool)}>
				<DesktopVersionBadge />
			</Show>
		</div>
	);
}

/** The download for the visitor's system, or where the app is available when it has none. */
function DownloadActions(props: { tool: ShellTool }) {
	const own = () => downloadFor(props.tool, visitorSystem());
	return (
		<div class="app-details__actions">
			<Show
				when={own()}
				fallback={<p class="app-details__availability">Available for {systemList(props.tool)}.</p>}
			>
				{(download) => (
					<>
						<a href={download().url} class="button button--primary button--large" download="">
							<DownloadIcon />
							Download for {SYSTEM_NAMES[download().os]}
						</a>
						<span class="muted">
							<Show when={props.tool.version}>{(version) => <>Version {version()}, </>}</Show>
							{downloadFacts(download())}
						</span>
					</>
				)}
			</Show>
			<DesktopBadge />
		</div>
	);
}

/**
 * What people install: a desktop app's downloads, or a browser app's desktop version, which the
 * page presents as a second way to use the app.
 */
function Downloads(props: { tool: ShellTool }) {
	const unsigned = () => props.tool.downloads.some((download) => download.os === "windows");
	return (
		<section class="app-details__downloads" aria-labelledby="app-downloads-heading">
			<Show
				when={hasDesktopVersion(props.tool)}
				fallback={<h2 id="app-downloads-heading">Downloads</h2>}
			>
				<h2 id="app-downloads-heading">Desktop version</h2>
				<p class="app-details__desktop-version">
					Install {props.tool.name} on your computer to use it without a connection. It opens in a
					window of its own. Signing in and cloud files still need a connection.
				</p>
			</Show>
			<ul class="download-list">
				<For each={props.tool.downloads}>
					{(download) => (
						<li class="card download">
							<div class="download__head">
								<div>
									<h3 class="download__system">{SYSTEM_NAMES[download.os]}</h3>
									<p class="muted">{downloadFacts(download)}</p>
								</div>
								<a href={download.url} class="button button--secondary" download="">
									<DownloadIcon />
									Download
									<span class="visually-hidden"> for {SYSTEM_NAMES[download.os]}</span>
								</a>
							</div>
							<dl class="facts facts--muted download__facts">
								<dt>SHA-256</dt>
								<dd>
									<code class="download__checksum">{download.sha256}</code>
								</dd>
							</dl>
						</li>
					)}
				</For>
			</ul>
			<Show when={unsigned()}>
				<p class="muted">
					The Windows build is not signed yet, so Windows may ask before it runs the app.
				</p>
			</Show>
			<Show when={props.tool.id !== OPENWARE_APP_ID && releases.openwareApp() !== undefined}>
				<OpenwareHint />
			</Show>
		</section>
	);
}

function ChangeLists(props: { changes: VersionChanges }) {
	return (
		<Show
			when={changeGroups(props.changes).length > 0}
			fallback={<p class="muted">No listed changes.</p>}
		>
			<For each={changeGroups(props.changes)}>
				{(group) => (
					<div class="changes__group">
						<h4 class="changes__label">{group.label}</h4>
						<ul class="changes__items">
							<For each={group.items}>{(item) => <li>{item}</li>}</For>
						</ul>
					</div>
				)}
			</For>
		</Show>
	);
}

/** The newest version's changes, then each earlier version folded away. */
function WhatsNew(props: { tool: ShellTool }) {
	const earlier = () => props.tool.changes.slice(1);
	return (
		<Show when={props.tool.changes[0]}>
			{(newest) => (
				<section class="app-details__changes" aria-labelledby="app-changes-heading">
					<h2 id="app-changes-heading">What's new</h2>
					<div class="card changes">
						<div class="changes__head">
							<h3 class="changes__version">Version {newest().version}</h3>
							<time class="muted" datetime={newest().date}>
								{formatDay(newest().date)}
							</time>
						</div>
						<ChangeLists changes={newest()} />
					</div>
					<Show when={earlier().length > 0}>
						<h3 class="changes__earlier">Earlier versions</h3>
						<ul class="changes__history">
							<For each={earlier()}>
								{(entry) => (
									<li>
										<details class="changes__older">
											<summary>
												<ChevronRightIcon size={16} />
												<span class="changes__older-version">Version {entry.version}</span>
												<span class="muted">
													<time datetime={entry.date}>{formatDay(entry.date)}</time>,{" "}
													{changeCount(entry)}
												</span>
											</summary>
											<ChangeLists changes={entry} />
										</details>
									</li>
								)}
							</For>
						</ul>
					</Show>
				</section>
			)}
		</Show>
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

function DesktopPrivacyNote(props: { tool: ShellTool }) {
	return (
		<section class="card app-details__card" aria-labelledby="app-privacy-heading">
			<h2 id="app-privacy-heading" class="card-title">
				<ShieldIcon />
				Privacy
			</h2>
			<Show
				when={props.tool.id === OPENWARE_APP_ID}
				fallback={<p>{props.tool.name} runs on your computer. Files you open stay on it.</p>}
			>
				<p>
					Openware runs on your computer. It asks this site which apps there are and downloads the
					ones you install. It needs no account.
				</p>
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
			<h2 id="app-privacy-heading" class="card-title">
				<ShieldIcon />
				Privacy
			</h2>
			<Switch
				fallback={
					<p>
						{props.tool.name} works on this device. Files you open are processed in your browser and
						are not uploaded.
					</p>
				}
			>
				<Match when={!local()}>
					<p>Files you open stay in your browser, except where “What it can do” says otherwise.</p>
				</Match>
				<Match when={keepsWork(props.tool)}>
					<p>
						Files you open are processed in your browser. While you are signed in, your work is
						saved to your account, with the text of your documents, so that you can go on with it on
						another computer. Signed out, it stays on this device.
					</p>
				</Match>
			</Switch>
			<p>
				While you use the assistant, what it reads in {props.tool.name} is sent to an AI provider.
			</p>
			<p class="muted">
				Openware lets {props.tool.name} use only the features listed on this page.
			</p>
		</section>
	);
}

/** How much of what is planned for the app is built, when the site knows it. */
function Progress(props: { tool: ShellTool }) {
	const [progress] = createResource(() => props.tool.project, readProgress);
	return (
		<Show when={progress()}>
			{(known) => (
				<section class="card app-details__card" aria-labelledby="app-progress-heading">
					<h2 id="app-progress-heading" class="card-title">
						<CheckIcon />
						Progress
					</h2>
					<p class="app-progress__figure">
						<strong>{percentOf(known())}%</strong> complete
					</p>
					<span class="app-progress__bar" aria-hidden="true">
						<span style={{ "inline-size": `${percentOf(known())}%` }} />
					</span>
					<p class="muted">
						{known().met.toLocaleString("en")} of {known().total.toLocaleString("en")} planned
						behaviours are built and pass their test.
					</p>
				</section>
			)}
		</Show>
	);
}

function VersionFacts(props: { tool: ShellTool }) {
	return (
		<section class="card app-details__card" aria-labelledby="app-version-heading">
			<h2 id="app-version-heading" class="card-title">
				<InfoIcon />
				Version
			</h2>
			<dl class="facts facts--muted">
				<Show when={props.tool.version}>
					{(version) => (
						<>
							<dt>Version</dt>
							<dd>{version()}</dd>
						</>
					)}
				</Show>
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
				<div class="app-details__main">
					<Show when={isDesktop(props.tool)} fallback={<Capabilities tool={props.tool} />}>
						<Downloads tool={props.tool} />
					</Show>
					<Show when={hasDesktopVersion(props.tool)}>
						<Downloads tool={props.tool} />
					</Show>
					<WhatsNew tool={props.tool} />
				</div>
				<div class="app-details__aside">
					<Progress tool={props.tool} />
					<Show when={isDesktop(props.tool)} fallback={<PrivacyNote tool={props.tool} />}>
						<DesktopPrivacyNote tool={props.tool} />
					</Show>
					<VersionFacts tool={props.tool} />
				</div>
			</div>
		</article>
	);
}
