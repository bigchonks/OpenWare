import type { LivePerson } from "@openware/platform/live-messages";
import { For, Show } from "solid-js";
import { router } from "../../router.ts";
import { account } from "../../services/account.ts";
import {
	keepsWork,
	type OpenSession,
	type RefusedDocument,
	sessionHref,
	sessions,
} from "../../services/sessions.ts";
import { openShare } from "../../services/sharing.ts";
import { openSignIn } from "../../services/sign-in.ts";
import { Avatar } from "../account/avatar.tsx";
import { CopyIcon, ShareIcon } from "../icons.tsx";
import { LoadError } from "../load-error.tsx";

/** Copies another person's document into the account, signing in first, and opens the copy. */
async function saveCopy(session: OpenSession): Promise<void> {
	if (!(await openSignIn())) return;
	const id = sessions.copy(session.id);
	if (id !== undefined) router.navigate(sessionHref({ id, tool: session.tool }));
}

/** Shares the person's own document, or copies the one of another person that is on screen. */
export function SharingButton(props: { session: OpenSession }) {
	const { id, tool, viewed } = props.session;
	const untouched = () => props.session.status() === "none";
	return (
		<Show
			when={viewed === undefined}
			fallback={
				<button
					type="button"
					class={`button button--small workspace-bar__share ${props.session.canEdit() ? "button--secondary" : "button--primary"}`}
					title="Save a copy of your own to change"
					onClick={() => void saveCopy(props.session)}
				>
					<CopyIcon size={16} />
					<span class="workspace-bar__share-label">Save a copy</span>
				</button>
			}
		>
			<Show when={keepsWork(tool)}>
				<button
					type="button"
					class="button button--small button--secondary workspace-bar__share"
					disabled={untouched()}
					title={untouched() ? "Make something first, then share it" : "Share"}
					onClick={() => void openShare({ id, tool: tool.id, title: props.session.title() })}
				>
					<ShareIcon size={16} />
					<span class="workspace-bar__share-label">Share</span>
				</button>
			</Show>
		</Show>
	);
}

/** People shown before the rest are counted. */
const SHOWN = 4;
const COLOURS = 6;

/** The same colour for the same person on everyone's screen. */
const colourOf = (person: string) =>
	[...person].reduce((sum, letter) => (sum * 31 + letter.charCodeAt(0)) % 9973, 7) % COLOURS;

/** Who else has the document open now. */
export function People(props: { people: LivePerson[] }) {
	const names = () =>
		props.people.map(({ name, role }) => (role === "view" ? `${name} (viewing)` : name)).join(", ");
	const more = () => props.people.length - SHOWN;
	return (
		<Show when={props.people.length > 0}>
			<ul class="bar-people" aria-label={`Also here: ${names()}`} title={names()}>
				<For each={props.people.slice(0, SHOWN)}>
					{({ name, person }) => (
						<li class="bar-people__one" data-colour={colourOf(person)}>
							<Avatar name={name} size="small" />
						</li>
					)}
				</For>
				<Show when={more() > 0}>
					<li class="bar-people__more">+{more()}</li>
				</Show>
			</ul>
		</Show>
	);
}

/** In place of a shared document that does not open: why, and what to do about it. */
export function Refused(props: { document: RefusedDocument }) {
	const { tool, id, shared, reason } = props.document;
	const email = () => account.state().email;
	return (
		<section class="page">
			<Show
				when={reason !== "unavailable"}
				fallback={
					<LoadError
						message="The document could not be loaded."
						onRetry={() => void sessions.view(tool, id, shared)}
					/>
				}
			>
				<div class="empty-state">
					<ShareIcon size={32} />
					<h1 class="empty-state__title">
						{reason === "sign-in"
							? "Sign in to open this document"
							: "You cannot open this document"}
					</h1>
					<Show
						when={reason === "sign-in"}
						fallback={
							<p>
								{email() === null
									? "Its link was turned off, or it was deleted. Ask its owner for a new link."
									: `It is not shared with ${email()}, or it was deleted. Ask its owner to invite this address.`}
							</p>
						}
					>
						<p>Use the address the invitation was sent to. An account is free.</p>
						<button type="button" class="button button--primary" onClick={() => void openSignIn()}>
							Sign in
						</button>
					</Show>
				</div>
			</Show>
		</section>
	);
}
