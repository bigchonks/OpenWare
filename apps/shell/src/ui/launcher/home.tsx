import { createSignal, For, Show } from "solid-js";
import { releases } from "../../releases.ts";
import { account } from "../../services/account.ts";
import { conversation } from "../../services/assistant/conversation.ts";
import { type LibraryApp, library, onComputer } from "../../services/library.ts";
import { AppTile } from "../app-tile.tsx";
import { Composer } from "../assistant/composer.tsx";
import { Ideas } from "../assistant/ideas.tsx";
import { TranscriptView } from "../assistant/transcript.tsx";
import { dismissOn } from "../dismiss.ts";
import { PlusIcon } from "../icons.tsx";
import { AppMenu } from "./menu.tsx";

/** The project decides an app's colour. The release has it for every app the platform offers. */
export const projectOf = (app: LibraryApp) => releases.find(app.id)?.project ?? app.id;

/** An installed app. A press starts it in its own window, and a dot says that it is open. */
function QuickApp(props: { app: LibraryApp }) {
	const [menu, setMenu] = createSignal(false);
	let root: HTMLLIElement | undefined;
	let icon: HTMLButtonElement | undefined;
	dismissOn(menu, () => setMenu(false), { root: () => root, toggle: () => icon });
	return (
		<li
			ref={root}
			class="quick-app"
			onContextMenu={(event) => {
				event.preventDefault();
				setMenu(props.app.busy === null);
			}}
		>
			<button
				ref={icon}
				type="button"
				class="quick-app__open"
				title={props.app.name}
				disabled={props.app.busy !== null}
				onClick={() => void library.start(props.app.id)}
			>
				<AppTile name={props.app.name} project={projectOf(props.app)} />
				<span class="quick-app__name">{props.app.name}</span>
				<Show when={props.app.running}>
					<span class="quick-app__running">
						<span class="visually-hidden">Open now</span>
					</span>
				</Show>
			</button>
			<AppMenu app={props.app} open={menu()} close={() => setMenu(false)} />
		</li>
	);
}

/** The installed apps along the top, or the way to the apps while there are none. */
function QuickLaunch(props: { showApps: () => void }) {
	const mine = () => (library.state()?.apps ?? []).filter(onComputer);
	const trouble = () => {
		const app = mine().find((one) => (one.problem ?? one.notice) !== null);
		return app === undefined ? undefined : `${app.name}: ${app.problem ?? app.notice}`;
	};
	return (
		<Show when={library.state()}>
			<section class="quick-launch" aria-label="Your apps">
				<Show
					when={mine().length > 0}
					fallback={
						<button type="button" class="button button--secondary" onClick={() => props.showApps()}>
							<PlusIcon size={16} />
							Install your first app
						</button>
					}
				>
					<ul class="quick-launch__list">
						<For each={mine()}>{(app) => <QuickApp app={app} />}</For>
					</ul>
				</Show>
				<Show when={trouble()}>
					{(text) => (
						<p class="quick-launch__problem" role="alert">
							{text()}
						</p>
					)}
				</Show>
			</section>
		</Show>
	);
}

function Credits() {
	return (
		<Show when={account.state().credits}>
			{(credits) => (
				<p class="composer-notice">
					{credits().left} of {credits().limit} credits left this month
				</p>
			)}
		</Show>
	);
}

function Start() {
	return (
		<div class="launcher-start">
			<div class="home-ask">
				<h1>What do you want to make?</h1>
				<Composer placeholder="Say what to make, and the right app opens and makes it" autofocus />
				<Ideas />
				<Credits />
			</div>
		</div>
	);
}

function Talk() {
	return (
		<div class="home-talk launcher-talk">
			<header class="home-talk__head">
				<h1>Assistant</h1>
				<button
					type="button"
					class="button button--quiet button--small"
					onClick={() => conversation.clear()}
				>
					<PlusIcon size={16} />
					New conversation
				</button>
			</header>
			<TranscriptView />
			<Composer placeholder="Reply" autofocus />
			<Credits />
		</div>
	);
}

/** Home: the installed apps to start, and the assistant. */
export function HomeScreen(props: { showApps: () => void }) {
	return (
		<>
			<QuickLaunch showApps={props.showApps} />
			<Show when={conversation.turns.length > 0} fallback={<Start />}>
				<Talk />
			</Show>
		</>
	);
}
