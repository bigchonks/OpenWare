import { For, Show } from "solid-js";
import { formatBytes, formatDate } from "../format.ts";
import { releases } from "../releases.ts";
import { modalState } from "../services/modal.ts";
import { clearScratch, SCRATCH_QUOTA_BYTES } from "../services/scratch.ts";
import { createStoredFiles, type ToolFiles } from "../stored-files.ts";

function StorageSettings() {
	const { files, refetch } = createStoredFiles();

	async function clear(group: ToolFiles): Promise<void> {
		const confirmed = await modalState.open({
			kind: "confirm",
			source: "Suite",
			request: {
				title: "Clear storage",
				message: `Delete all ${group.files.length} files ${group.name} keeps in this browser?`,
				confirmLabel: "Clear",
				tone: "danger",
			},
		});
		if (!confirmed) return;
		await clearScratch(group.tool);
		await refetch();
	}

	return (
		<section aria-labelledby="storage-heading">
			<h2 id="storage-heading">Storage</h2>
			<p>
				Each tool may keep up to {formatBytes(SCRATCH_QUOTA_BYTES)} of working files in this
				browser.
			</p>
			<Show
				when={(files() ?? []).length > 0}
				fallback={<p class="muted">No tool is using storage.</p>}
			>
				<ul class="plain-list">
					<For each={files()}>
						{(group) => (
							<li class="storage-row">
								<span>
									{group.name}: {formatBytes(group.used)}
								</span>
								<button type="button" onClick={() => void clear(group)}>
									Clear<span class="visually-hidden"> {group.name} storage</span>
								</button>
							</li>
						)}
					</For>
				</ul>
			</Show>
		</section>
	);
}

function ReleaseInfo() {
	return (
		<section aria-labelledby="release-heading">
			<h2 id="release-heading">About this site</h2>
			<Show when={releases.release()} fallback={<p class="muted">No release is published yet.</p>}>
				{(release) => (
					<dl class="facts">
						<dt>Environment</dt>
						<dd>{releases.environment()}</dd>
						<dt>Release</dt>
						<dd>
							<code>{release().id}</code>
						</dd>
						<dt>Published</dt>
						<dd>{formatDate(release().created_at)}</dd>
						<dt>Source commit</dt>
						<dd>
							<code>{release().commit.slice(0, 12)}</code>
						</dd>
					</dl>
				)}
			</Show>
		</section>
	);
}

export function SettingsPage() {
	return (
		<section class="page" aria-labelledby="settings-heading">
			<h1 id="settings-heading">Settings</h1>
			<p class="lead">The theme setting is at the top of every page.</p>
			<StorageSettings />
			<ReleaseInfo />
		</section>
	);
}
