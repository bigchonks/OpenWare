import { For, type JSX, Show } from "solid-js";
import { formatBytes, formatDate } from "../../format.ts";
import { releases } from "../../releases.ts";
import { modalState } from "../../services/modal.ts";
import { clearScratch, SCRATCH_QUOTA_BYTES } from "../../services/scratch.ts";
import { createStoredFiles, type ToolFiles } from "../../stored-files.ts";
import { AppTile } from "../app-tile.tsx";
import { fileCount } from "../files/file-parts.tsx";
import { ArrowRightIcon, DeviceIcon, InfoIcon, ThemeIcon } from "../icons.tsx";
import { Link } from "../link.tsx";
import { Loading } from "../loading.tsx";
import { ThemeOptions } from "../settings/theme-options.tsx";
import { meterTone } from "../storage-meter.tsx";

function SettingsCard(props: {
	id: string;
	title: string;
	icon: JSX.Element;
	description?: JSX.Element;
	children: JSX.Element;
}) {
	return (
		<section class="card settings-card" aria-labelledby={props.id}>
			<header class="settings-card__header">
				<span class="settings-card__icon">{props.icon}</span>
				<div class="settings-card__heading">
					<h2 id={props.id}>{props.title}</h2>
					<Show when={props.description}>
						<p class="settings-card__description">{props.description}</p>
					</Show>
				</div>
			</header>
			{props.children}
		</section>
	);
}

function UsageRow(props: { group: ToolFiles; onClear: () => void }) {
	return (
		<li class="usage-row">
			<AppTile name={props.group.name} project={props.group.project} />
			<div class="usage-row__main">
				<div class="usage-row__top">
					<span class="usage-row__name">{props.group.name}</span>
					<span class="usage-row__amount">
						{formatBytes(props.group.used)} of {formatBytes(SCRATCH_QUOTA_BYTES)}
					</span>
				</div>
				<progress
					value={props.group.used}
					max={SCRATCH_QUOTA_BYTES}
					aria-label={`${props.group.name} storage used`}
					data-tone={meterTone(props.group.used / SCRATCH_QUOTA_BYTES)}
				/>
				<span class="usage-row__files">{fileCount(props.group.files.length)}</span>
			</div>
			<button
				type="button"
				class="button button--small button--secondary"
				onClick={() => props.onClear()}
			>
				Clear<span class="visually-hidden"> {props.group.name} storage</span>
			</button>
		</li>
	);
}

function StorageSettings() {
	const { files, refetch } = createStoredFiles();

	async function clear(group: ToolFiles): Promise<void> {
		const confirmed = await modalState.open({
			kind: "confirm",
			source: "Suite",
			request: {
				title: "Clear storage",
				message:
					group.files.length === 1
						? `Delete the 1 file ${group.name} keeps in this browser?`
						: `Delete all ${fileCount(group.files.length)} ${group.name} keeps in this browser?`,
				confirmLabel: "Clear",
				tone: "danger",
			},
		});
		if (!confirmed) return;
		await clearScratch(group.tool);
		await refetch();
	}

	return (
		<SettingsCard
			id="storage-heading"
			title="Storage"
			icon={<DeviceIcon />}
			description={`Each app may keep up to ${formatBytes(SCRATCH_QUOTA_BYTES)} of working files in this browser.`}
		>
			<Show when={files()} fallback={<Loading label="Loading storage..." />}>
				{(groups) => (
					<Show
						when={groups().length > 0}
						fallback={<p class="settings-card__empty">No app is using storage in this browser.</p>}
					>
						<ul class="usage-list">
							<For each={groups()}>
								{(group) => <UsageRow group={group} onClear={() => void clear(group)} />}
							</For>
						</ul>
					</Show>
				)}
			</Show>
			<Link href="/files" class="arrow-link settings-card__link">
				See your files
				<ArrowRightIcon />
			</Link>
		</SettingsCard>
	);
}

const ENVIRONMENT_NAMES: Record<string, string> = { production: "Production", staging: "Staging" };

function ReleaseInfo() {
	const environment = () => releases.environment() ?? "";
	return (
		<SettingsCard id="release-heading" title="About this site" icon={<InfoIcon />}>
			<Show when={releases.release()} fallback={<p class="muted">No release is published yet.</p>}>
				{(release) => (
					<dl class="settings-facts">
						<div>
							<dt>Environment</dt>
							<dd>
								<span class={environment() === "staging" ? "badge badge--warning" : "badge"}>
									{ENVIRONMENT_NAMES[environment()] ?? environment()}
								</span>
							</dd>
						</div>
						<div>
							<dt>Release</dt>
							<dd>
								<code>{release().id}</code>
							</dd>
						</div>
						<div>
							<dt>Published</dt>
							<dd>{formatDate(release().created_at)}</dd>
						</div>
						<div>
							<dt>Source commit</dt>
							<dd>
								<code>{release().commit.slice(0, 12)}</code>
							</dd>
						</div>
					</dl>
				)}
			</Show>
		</SettingsCard>
	);
}

/** The Settings page at /settings. */
export function SettingsPage() {
	return (
		<section class="page settings-page" aria-labelledby="settings-heading">
			<header class="page-header">
				<h1 id="settings-heading">Settings</h1>
				<p class="lead">Choose how Suite looks and manage what apps keep in this browser.</p>
			</header>
			<div class="settings-layout">
				<div class="settings-layout__main">
					<SettingsCard
						id="appearance-heading"
						title="Appearance"
						icon={<ThemeIcon />}
						description="System follows your device. The Theme menu at the top of every page changes the same setting."
					>
						<ThemeOptions />
					</SettingsCard>
					<StorageSettings />
				</div>
				<ReleaseInfo />
			</div>
		</section>
	);
}
