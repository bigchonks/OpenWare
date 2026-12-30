import { createSignal, For, onMount, Show } from "solid-js";
import { modalState } from "../services/modal.ts";
import { sessionHref } from "../services/sessions.ts";
import { type Sharing, sharingApi } from "../services/sharing.ts";
import { messageOf, Problem } from "./files/folders.tsx";
import { CloseIcon, UserIcon } from "./icons.tsx";
import { LoadError } from "./load-error.tsx";
import { Loading } from "./loading.tsx";
import { Frame, type Of } from "./modal-parts.tsx";

/** The people invited, each with the way to take them off. */
function People(props: { people: string[]; busy: boolean; onRemove: (email: string) => void }) {
	return (
		<Show when={props.people.length > 0}>
			<ul class="share-people" aria-label="People invited">
				<For each={props.people}>
					{(email) => (
						<li class="share-person">
							<UserIcon size={18} class="share-person__icon" />
							<span class="share-person__email" title={email}>
								{email}
							</span>
							<span class="share-person__role">Can view</span>
							<button
								type="button"
								class="button button--quiet button--icon button--small"
								aria-label={`Remove ${email}`}
								title="Remove"
								disabled={props.busy}
								onClick={() => props.onRemove(email)}
							>
								<CloseIcon size={14} />
							</button>
						</li>
					)}
				</For>
			</ul>
		</Show>
	);
}

/** The document's link: the way to make one, or the link with the ways to copy it and turn it off. */
function LinkPart(props: {
	address: string | undefined;
	busy: boolean;
	onChange: (on: boolean) => void;
}) {
	const [copied, setCopied] = createSignal(false);
	let field: HTMLInputElement | undefined;
	const copy = async () => {
		field?.select();
		try {
			await navigator.clipboard.writeText(props.address ?? "");
			setCopied(true);
		} catch {
			// The link stays selected, so the person can copy it.
		}
	};
	return (
		<section class="share-link" aria-labelledby="share-link-heading">
			<h3 id="share-link-heading">Link</h3>
			<Show
				when={props.address}
				fallback={
					<>
						<p class="hint">Without a link, only the people you invite can open it.</p>
						<button
							type="button"
							class="button button--secondary"
							disabled={props.busy}
							onClick={() => {
								setCopied(false);
								props.onChange(true);
							}}
						>
							Create link
						</button>
					</>
				}
			>
				{(address) => (
					<>
						<p class="hint">Anyone with this link can view it, without an account.</p>
						<div class="share-row">
							<input
								ref={field}
								type="text"
								readOnly
								aria-label="Link to the document"
								value={address()}
								onFocus={(event) => event.currentTarget.select()}
							/>
							<button type="button" class="button button--primary" onClick={() => void copy()}>
								{copied() ? "Copied" : "Copy link"}
							</button>
						</div>
						<button
							type="button"
							class="button button--quiet button--small share-link__off"
							disabled={props.busy}
							onClick={() => props.onChange(false)}
						>
							Turn off link
						</button>
					</>
				)}
			</Show>
		</section>
	);
}

/** Who a document is shared with, and the changes to it, one at a time. */
function createSharing(id: string) {
	const [now, setNow] = createSignal<Sharing>();
	const [failure, setFailure] = createSignal<string>();
	const [problem, setProblem] = createSignal<string>();
	const [said, setSaid] = createSignal("");
	const [busy, setBusy] = createSignal(false);
	async function load(): Promise<void> {
		setFailure(undefined);
		try {
			setNow(await sharingApi.read(id));
		} catch (error) {
			setFailure(messageOf(error));
		}
	}
	/** Makes a change and says how it went. Answers whether it was made. */
	async function change<T extends Sharing>(
		work: () => Promise<T>,
		done: (answer: T) => string,
	): Promise<boolean> {
		if (busy()) return false;
		setBusy(true);
		setProblem(undefined);
		setSaid("");
		try {
			const answer = await work();
			setNow({ people: answer.people, link: answer.link });
			setSaid(done(answer));
			return true;
		} catch (error) {
			setProblem(messageOf(error));
			return false;
		} finally {
			setBusy(false);
		}
	}
	return { now, failure, problem, said, busy, load, change };
}

const invited = (address: string, emailed: boolean) =>
	emailed
		? `${address} can view it now, and has an email with the way there.`
		: `${address} can view it now, but the email could not be sent. Once they sign in, it is on their Files page.`;

const FIELD = "share-email";
const toField = () => document.getElementById(FIELD)?.focus();

function InviteForm(props: { busy: boolean; onInvite: (address: string) => Promise<boolean> }) {
	const [email, setEmail] = createSignal("");
	const invite = async () => {
		const address = email().trim();
		if (address !== "" && (await props.onInvite(address))) setEmail("");
		toField();
	};
	return (
		<form
			class="share-invite"
			onSubmit={(event) => {
				event.preventDefault();
				void invite();
			}}
		>
			<label for={FIELD}>Invite by email</label>
			<div class="share-row">
				<input
					id={FIELD}
					type="email"
					autocomplete="off"
					placeholder="name@example.com"
					maxLength={254}
					data-autofocus=""
					value={email()}
					onInput={(event) => setEmail(event.currentTarget.value)}
				/>
				<button
					type="submit"
					class="button button--primary"
					disabled={email().trim() === "" || props.busy}
				>
					Invite
				</button>
			</div>
		</form>
	);
}

/** Who can open a document besides its owner: people invited by address, and anyone with its link. */
export function ShareBody(props: { request: Of<"share"> }) {
	const { id, title, tool } = props.request.document;
	const sharing = createSharing(id);
	onMount(() => void sharing.load());

	const invite = (address: string) =>
		sharing.change(
			() => sharingApi.invite(id, address),
			({ emailed }) => invited(address, emailed),
		);
	const remove = async (address: string) => {
		await sharing.change(
			() => sharingApi.uninvite(id, address),
			() => `${address} can no longer open it.`,
		);
		toField();
	};
	const setLink = async (on: boolean) => {
		await sharing.change(
			() => sharingApi.setLink(id, on),
			() => (on ? "The link is ready." : "The link no longer works."),
		);
		// The button that was pressed has gone.
		document.querySelector<HTMLElement>(".share-link button")?.focus();
	};
	const address = (link: string | null) =>
		link === null
			? undefined
			: `${location.origin}${sessionHref({ id, tool, viewed: { shared: link } })}`;

	return (
		<Frame
			request={props.request}
			title={`Share ${title}`}
			description="People you share it with can view it, but not change it."
			actions={
				<button
					type="button"
					class="button button--secondary"
					onClick={() => modalState.cancel(props.request)}
				>
					Done
				</button>
			}
		>
			<InviteForm busy={sharing.busy()} onInvite={invite} />
			<p class="share-said hint" role="status">
				{sharing.said()}
			</p>
			<Problem text={sharing.problem()} />
			<Show
				when={sharing.now()}
				fallback={
					<Show when={sharing.failure()} fallback={<Loading label="Loading who can open it..." />}>
						{(reason) => <LoadError message={reason()} onRetry={sharing.load} />}
					</Show>
				}
			>
				{(now) => (
					<>
						<People
							people={now().people}
							busy={sharing.busy()}
							onRemove={(who) => void remove(who)}
						/>
						<LinkPart
							address={address(now().link)}
							busy={sharing.busy()}
							onChange={(on) => void setLink(on)}
						/>
					</>
				)}
			</Show>
		</Frame>
	);
}
