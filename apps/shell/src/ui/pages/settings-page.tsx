import { For, type JSX, Show } from "solid-js";
import { formatBytes, formatDate } from "../../format.ts";
import { releases } from "../../releases.ts";
import { account } from "../../services/account.ts";
import { modalState } from "../../services/modal.ts";
import { clearScratch, SCRATCH_QUOTA_BYTES } from "../../services/scratch.ts";
import { SHELL } from "../../services/source.ts";
import { createStoredFiles, type ToolFiles } from "../../stored-files.ts";
import { AppTile } from "../app-tile.tsx";
import { DeviceFiles } from "../files/device-files.tsx";
import { attempt, fileCount } from "../files/file-parts.tsx";
import { focusAfterRemoval } from "../focus.ts";
import { ArrowRightIcon, ConnectIcon, DeviceIcon, InfoIcon, LanguageIcon } from "../icons.tsx";
import { LanguageSwitch } from "../language-switch.tsx";
import { Link } from "../link.tsx";
import { LoadError } from "../load-error.tsx";
import { Loading } from "../loading.tsx";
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
				<span class="icon-chip">{props.icon}</span>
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
				class="button button--small button--secondary usage-row__clear"
				onClick={() => props.onClear()}
			>
				Clear<span class="visually-hidden"> {props.group.name} storage</span>
			</button>
		</li>
	);
}

function StorageSettings() {
	const { files, failed, refetch } = createStoredFiles();

	async function clear(group: ToolFiles): Promise<void> {
		const confirmed = await modalState.open({
			kind: "confirm",
			source: SHELL,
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
		const index = (files() ?? []).findIndex((listed) => listed.tool === group.tool);
		attempt(`Could not clear ${group.name} storage`, async () => {
			await clearScratch(group.tool);
			await refetch();
			// The app's row goes with its Clear button: the next app's takes focus, else the card's heading.
			focusAfterRemoval(".usage-row__clear", index, "#storage-heading");
		});
	}

	return (
		<SettingsCard
			id="storage-heading"
			title="Storage"
			icon={<DeviceIcon />}
			description={`Each app may keep up to ${formatBytes(SCRATCH_QUOTA_BYTES)} of working files in this browser.`}
		>
			<Show
				when={!failed()}
				fallback={
					<LoadError
						message="The storage of this browser could not be read."
						onRetry={() => refetch()}
					/>
				}
			>
				<Show when={files()} fallback={<Loading label="Loading storage..." />}>
					{(groups) => (
						<Show
							when={groups().length > 0}
							fallback={
								<p class="empty-state empty-state--compact">
									No app is using storage in this browser.
								</p>
							}
						>
							<ul class="row-list">
								<For each={groups()}>
									{(group) => <UsageRow group={group} onClear={() => void clear(group)} />}
								</For>
							</ul>
							<details class="settings-files">
								<summary>Show the files</summary>
								<DeviceFiles groups={groups()} onChange={async () => refetch()} />
							</details>
						</Show>
					)}
				</Show>
			</Show>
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
				<p class="lead">
					Choose the language of the apps and manage what they keep in this browser.
				</p>
			</header>
			<div class="settings-layout">
				<div class="settings-layout__main">
					<SettingsCard
						id="language-heading"
						title="Language"
						icon={<LanguageIcon />}
						description="The language the apps are shown in. An app that is not in it yet is shown in English."
					>
						<LanguageSwitch />
					</SettingsCard>
					<Show when={account.agentsOn()}>
						<SettingsCard
							id="connect-ai-heading"
							title="Connect your AI"
							icon={<ConnectIcon />}
							description="Let an AI app you already use, such as Claude Code, work in the documents you have open."
						>
							<Link href="/connect" class="arrow-link">
								How to connect
								<ArrowRightIcon />
							</Link>
						</SettingsCard>
					</Show>
					<StorageSettings />
				</div>
				<ReleaseInfo />
			</div>
		</section>
	);
}
