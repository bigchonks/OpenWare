import { For, Show } from "solid-js";
import { appHref } from "../../downloads.ts";
import { formatEdited } from "../../format.ts";
import { releases, type ShellTool } from "../../releases.ts";
import { account } from "../../services/account.ts";
import { conversation } from "../../services/assistant/conversation.ts";
import { sessionHref, sessions } from "../../services/sessions.ts";
import { fallbackDescription } from "../app-card.tsx";
import { AppTile } from "../app-tile.tsx";
import { AssistantNotice, Composer, sendRequest } from "../assistant/composer.tsx";
import { TranscriptView } from "../assistant/transcript.tsx";
import { ArrowRightIcon, PlusIcon } from "../icons.tsx";
import { Link } from "../link.tsx";
import { Logo } from "../logo.tsx";
import { DesktopStrip } from "../openware-download.tsx";

const APPS_SHOWN = 8;
const RECENT_SHOWN = 5;
const PLACEHOLDER = "Ask a question, or say what to make";

/** Requests to start with, each for an app the release has. */
const IDEAS: { app?: string; text: string }[] = [
	{ app: "press", text: "Write a one-page document about snakes" },
	{ app: "slides", text: "Make five slides on how bees make honey" },
	{ text: "What is the difference between a WAV and an MP3?" },
];

function Ideas() {
	const offered = () =>
		IDEAS.filter((idea) => idea.app === undefined || releases.find(idea.app) !== undefined);
	return (
		<Show when={account.assistantOn() !== false}>
			<ul class="home-ideas" aria-label="Ideas">
				<For each={offered()}>
					{(idea) => (
						<li>
							<button type="button" class="chip" onClick={() => void sendRequest(idea.text)}>
								{idea.text}
							</button>
						</li>
					)}
				</For>
			</ul>
		</Show>
	);
}

function AppButton(props: { tool: ShellTool }) {
	return (
		<li>
			<Link href={appHref(props.tool)} class="home-app">
				<AppTile name={props.tool.name} project={props.tool.project} />
				<span class="home-app__text">
					<span class="home-app__name">{props.tool.name}</span>
					<span class="home-app__about">
						{props.tool.description || fallbackDescription(props.tool)}
					</span>
				</span>
			</Link>
		</li>
	);
}

function Apps() {
	return (
		<section class="home-section" aria-labelledby="home-apps">
			<header class="home-section__head">
				<h2 id="home-apps">Apps</h2>
				<Show when={releases.tools().length > APPS_SHOWN}>
					<Link href="/apps" class="arrow-link">
						All apps
						<ArrowRightIcon />
					</Link>
				</Show>
			</header>
			<Show
				when={releases.tools().length > 0}
				fallback={<p class="muted">No apps yet. They appear here as soon as they are published.</p>}
			>
				<ul class="home-apps">
					<For each={releases.tools().slice(0, APPS_SHOWN)}>
						{(tool) => <AppButton tool={tool} />}
					</For>
				</ul>
			</Show>
		</section>
	);
}

/** The documents changed last, in the account and in this tab. */
function Recent() {
	const documents = () => {
		const open = sessions
			.open()
			.filter((session) => !sessions.saved().some(({ id }) => id === session.id));
		return [
			...open.map((session) => ({
				href: sessionHref(session),
				title: session.title(),
				tool: session.tool.id,
				when: "Open now",
			})),
			...sessions.saved().map((session) => ({
				href: sessionHref(session),
				title: session.title,
				tool: session.tool,
				when: formatEdited(session.modifiedAt),
			})),
		]
			.flatMap((document) => {
				const tool = releases.find(document.tool);
				return tool === undefined ? [] : [{ ...document, tool }];
			})
			.slice(0, RECENT_SHOWN);
	};
	return (
		<Show when={documents().length > 0}>
			<section class="home-section" aria-labelledby="home-recent">
				<header class="home-section__head">
					<h2 id="home-recent">Recent</h2>
					<Link href="/files" class="arrow-link">
						All files
						<ArrowRightIcon />
					</Link>
				</header>
				<ul class="home-recent">
					<For each={documents()}>
						{(document) => (
							<li>
								<Link href={document.href} class="home-document">
									<AppTile name={document.tool.name} project={document.tool.project} size="small" />
									<span class="home-document__title">{document.title}</span>
									<span class="home-document__when">{document.when}</span>
								</Link>
							</li>
						)}
					</For>
				</ul>
			</section>
		</Show>
	);
}

function Start() {
	return (
		<div class="home">
			<div class="home-ask">
				<Logo size={72} />
				<h1>What do you want to make?</h1>
				<Composer placeholder={PLACEHOLDER} autofocus />
				<Ideas />
				<AssistantNotice />
			</div>
			<Apps />
			<Recent />
			<Show when={releases.openwareApp()}>
				{(openware) => <DesktopStrip openware={openware()} />}
			</Show>
		</div>
	);
}

/** A conversation that needed no document so far. Once it does, it goes on beside the document. */
function Talk() {
	return (
		<div class="home-talk">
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
			<AssistantNotice />
		</div>
	);
}

/** Home at /: a request to the assistant, the apps, the newest documents and the desktop app. */
export function HomePage() {
	return (
		<Show when={conversation.turns.length > 0 && !conversation.moved()} fallback={<Start />}>
			<Talk />
		</Show>
	);
}
