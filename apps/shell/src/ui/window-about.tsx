import { For, Match, Show, Switch } from "solid-js";
import { changeGroups } from "../changes.ts";
import { formatBytes } from "../format.ts";
import { OPENS_IN_BROWSER } from "../services/desktop-window.ts";
import { library } from "../services/library.ts";
import {
	openOutside,
	type ProgramState,
	type ProgramUpdate,
	program,
} from "../services/window-program.ts";
import { FormError } from "./account/sign-in-parts.tsx";
import { ChevronDownIcon, ExternalIcon } from "./icons.tsx";

const CHANNEL_NAMES: Record<string, string> = { stable: "Stable", preview: "Preview" };

export const channelName = (channel: string): string => CHANNEL_NAMES[channel] ?? channel;

/** How much of an update has arrived, in words: "3.2 MB of 15 MB". */
export function progressText(progress: { received: number; total: number }): string {
	const received = formatBytes(progress.received);
	return progress.total > 0 ? `${received} of ${formatBytes(progress.total)}` : received;
}

const busy = (state: ProgramState): boolean => state.updates.state !== "idle";

function Channel(props: { state: ProgramState }) {
	return (
		<div class="window-about__channel">
			<label class="window-about__field">
				<span>Update channel</span>
				<span class="window-about__select">
					<select
						value={props.state.channel}
						disabled={busy(props.state)}
						aria-describedby="window-about-channel-hint"
						onChange={(event) => void program.follow(event.currentTarget.value)}
					>
						<For each={props.state.channels}>
							{(channel) => <option value={channel}>{channelName(channel)}</option>}
						</For>
					</select>
					<ChevronDownIcon size={16} />
				</span>
			</label>
			<p id="window-about-channel-hint" class="hint">
				Preview gets new versions before Stable does. The window loads again when you change it.
			</p>
		</div>
	);
}

function Changes(props: { update: ProgramUpdate }) {
	return (
		<Show when={props.update.changes.length > 0}>
			<div class="window-about__changes">
				<For each={props.update.changes}>
					{(entry) => (
						<section>
							<h3 class="window-about__version">Version {entry.version}</h3>
							<Show
								when={changeGroups(entry).length > 0}
								fallback={<p class="muted">No listed changes.</p>}
							>
								<For each={changeGroups(entry)}>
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
						</section>
					)}
				</For>
			</div>
		</Show>
	);
}

function Installing(props: { state: ProgramState }) {
	const progress = () => props.state.updates.progress;
	const version = () => props.state.updates.available?.version;
	return (
		<div class="window-about__installing">
			<p id="window-about-installing">
				{version() === undefined
					? "Installing the update..."
					: `Installing version ${version()}...`}
			</p>
			<Show when={progress()} fallback={<progress aria-labelledby="window-about-installing" />}>
				{(now) => (
					<>
						<progress
							aria-labelledby="window-about-installing"
							value={now().received}
							max={Math.max(now().total, now().received, 1)}
						/>
						<p class="hint">{progressText(now())}</p>
					</>
				)}
			</Show>
		</div>
	);
}

/** What the About dialog of a desktop window shows under its version: the channel and the updates. */
export function WindowAbout(props: { state: ProgramState }) {
	const updates = () => props.state.updates;
	return (
		<div class="window-about">
			<Show when={props.state.channels.length > 1}>
				<Channel state={props.state} />
			</Show>
			<Show when={updates().supported}>
				<label class="window-about__check">
					<input
						type="checkbox"
						checked={updates().automatic}
						onChange={(event) => void program.setAutomatic(event.currentTarget.checked)}
					/>
					Install updates automatically
				</label>
			</Show>
			<Show when={library.state()}>
				{(kept) => (
					<label class="window-about__check">
						<input
							type="checkbox"
							checked={kept().shortcuts}
							onChange={(event) => void library.setShortcuts(event.currentTarget.checked)}
						/>
						Add installed apps to the application menu
					</label>
				)}
			</Show>
			<FormError id="window-about-problem" message={updates().problem ?? program.failure()} />
			<div role="status" class="window-about__status">
				<Switch>
					<Match when={!updates().supported}>
						<p class="muted">Updates are not available in this build.</p>
					</Match>
					<Match when={updates().state === "installing"}>
						<Installing state={props.state} />
					</Match>
					<Match when={updates().state === "checking"}>
						<p class="loading">
							<span class="spinner" aria-hidden="true" />
							Checking for updates...
						</p>
					</Match>
					<Match when={updates().ready}>
						{(version) => (
							<p>
								Version {version()} is installed. It starts the next time you open{" "}
								{props.state.name}.
							</p>
						)}
					</Match>
					<Match when={updates().available}>
						{(found) => (
							<p>
								Version {found().version} is available
								<Show when={found().size > 0}>, {formatBytes(found().size)}</Show>.
							</p>
						)}
					</Match>
					<Match when={updates().checked && updates().problem === null}>
						<p>{props.state.name} is up to date.</p>
					</Match>
				</Switch>
			</div>
			<Show when={updates().state !== "installing" && updates().available}>
				{(found) => <Changes update={found()} />}
			</Show>
		</div>
	);
}

/**
 * The dialog's buttons. They stay where they are while the program works, so keyboard focus stays
 * too: a button that would do nothing only looks disabled.
 */
export function WindowAboutActions(props: { state: ProgramState; onClose: () => void }) {
	const updates = () => props.state.updates;
	const found = () => updates().available;
	const unless = (run: () => unknown) => () => {
		if (!busy(props.state)) void run();
	};
	return (
		<>
			<button type="button" class="button button--secondary" onClick={() => props.onClose()}>
				Close
			</button>
			<Show when={updates().ready}>
				<button
					type="button"
					class="button button--primary modal__confirm"
					data-autofocus=""
					onClick={() => void program.install()}
				>
					Restart Now
				</button>
			</Show>
			<Show when={updates().supported && updates().ready === null}>
				<button
					type="button"
					class={`button ${found() === null ? "button--primary modal__confirm" : "button--secondary"}`}
					data-autofocus={found() === null ? "" : undefined}
					aria-disabled={busy(props.state)}
					onClick={unless(program.check)}
				>
					Check for Updates
				</button>
				<Show when={found()}>
					{(update) => (
						<Show
							when={update().installable}
							fallback={
								<Show when={update().page}>
									{(page) => (
										<button
											type="button"
											class="button button--primary modal__confirm"
											data-autofocus=""
											title={OPENS_IN_BROWSER}
											onClick={() => openOutside(page())}
										>
											Open download page
											<ExternalIcon size={16} />
										</button>
									)}
								</Show>
							}
						>
							<button
								type="button"
								class="button button--primary modal__confirm"
								data-autofocus=""
								aria-disabled={busy(props.state)}
								onClick={unless(program.install)}
							>
								Update and Restart
							</button>
						</Show>
					)}
				</Show>
			</Show>
		</>
	);
}
