import type { CloudFile, Suite } from "@suite/tool-sdk";
import { For, onMount, Show } from "solid-js";
import { formatBytes } from "../../../shared/format-bytes.ts";
import { planLabel } from "../logic/plan-label.ts";
import { createAccountState } from "../state.ts";
import "./account-panel.css";

function PersonIcon() {
	return (
		<svg
			viewBox="0 0 16 16"
			fill="none"
			stroke="currentColor"
			stroke-width="1.5"
			aria-hidden="true"
		>
			<circle cx="8" cy="5.5" r="2.75" />
			<path d="M2.75 13.5c.6-2.4 2.7-3.75 5.25-3.75s4.65 1.35 5.25 3.75" />
		</svg>
	);
}

function OpenedFile(props: { text: string | null }) {
	return (
		<div class="account-panel__group">
			<h3>Opened file</h3>
			<div role="status" class="account-panel__well">
				<Show
					when={props.text}
					fallback={<p class="account-panel__hint">Open a cloud file to see it here.</p>}
				>
					{(text) => (
						<p data-testid="opened" class="account-panel__opened">
							{text()}
						</p>
					)}
				</Show>
			</div>
		</div>
	);
}

function CloudFiles(props: { files: CloudFile[]; signedIn: boolean }) {
	const empty = () =>
		props.signedIn ? "No cloud files yet." : "Sign in to keep files in the cloud.";
	return (
		<div class="account-panel__group">
			<h3>Cloud files</h3>
			<Show when={props.files.length > 0} fallback={<p class="account-panel__hint">{empty()}</p>}>
				<ul aria-label="Cloud files" class="account-panel__files">
					<For each={props.files}>
						{(file) => (
							<li>
								<span class="account-panel__file-name">{file.name}</span>
								<span class="account-panel__file-size">{formatBytes(file.size)}</span>
							</li>
						)}
					</For>
				</ul>
			</Show>
		</div>
	);
}

export function AccountPanel(props: { suite: Suite }) {
	const state = createAccountState(props.suite);
	onMount(() => void state.load());

	return (
		<section class="account-panel" aria-labelledby="account-heading">
			<div class="panel-header">
				<h2 id="account-heading">Account and cloud</h2>
			</div>
			<div class="account-panel__profile">
				<PersonIcon />
				<p data-testid="plan" class="account-panel__plan">
					{planLabel(state.user())}
				</p>
				<p data-testid="theme" class="account-panel__theme">
					Theme: {state.themeMode()}
				</p>
			</div>
			<Show
				when={state.renderAllowed()}
				fallback={<p class="notice">Server rendering needs the Suite plan.</p>}
			>
				<p class="notice notice--success">Server rendering is included in your plan.</p>
			</Show>
			<div class="account-panel__actions">
				<button type="button" onClick={() => void state.saveNote()} disabled={state.signedOut()}>
					Save note to cloud
				</button>
				<button type="button" onClick={() => void state.openNote()} disabled={state.signedOut()}>
					Open from cloud
				</button>
				<button type="button" onClick={() => void state.render()}>
					Queue render
				</button>
			</div>
			<Show when={state.error()}>
				{(message) => (
					<p role="alert" class="notice notice--danger">
						{message()}
					</p>
				)}
			</Show>
			<OpenedFile text={state.opened()} />
			<CloudFiles files={state.files()} signedIn={state.user() !== null} />
		</section>
	);
}
