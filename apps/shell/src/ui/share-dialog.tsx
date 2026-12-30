import type { ShareRole } from "@openware/platform/live-messages";
import { createSignal, For, onMount, Show } from "solid-js";
import { modalState } from "../services/modal.ts";
import { sessionHref, sessions } from "../services/sessions.ts";
import { canWorkTogether, type Sharing, sharingApi } from "../services/sharing.ts";
import { messageOf, Problem } from "./files/folders.tsx";
import { ChevronDownIcon, CloseIcon, UserIcon } from "./icons.tsx";
import { LoadError } from "./load-error.tsx";
import { Loading } from "./loading.tsx";
import { Frame, type Of } from "./modal-parts.tsx";

const ROLES: Record<ShareRole, string> = { view: "Can view", edit: "Can edit" };

/** What somebody may do: a choice where the app lets people work together, and words elsewhere. */
function Role(props: {
	label: string;
	role: ShareRole;
	together: boolean;
	busy: boolean;
	onChange: (role: ShareRole) => void;
}) {
	return (
		<Show when={props.together} fallback={<span class="share-role">{ROLES[props.role]}</span>}>
			<span class="share-role share-role--choice">
				<select
					aria-label={props.label}
					value={props.role}
					disabled={props.busy}
					onChange={(event) => props.onChange(event.currentTarget.value as ShareRole)}
				>
					<For each={Object.entries(ROLES)}>
						{([role, text]) => (
							<option value={role} selected={role === props.role}>
								{text}
							</option>
						)}
					</For>
				</select>
				<ChevronDownIcon size={14} />
			</span>
		</Show>
	);
}

/** The people invited, each with what they may do and the way to take them off. */
function People(props: {
	people: Sharing["people"];
	together: boolean;
	busy: boolean;
	onRole: (email: string, role: ShareRole) => void;
	onRemove: (email: string) => void;
}) {
	return (
		<Show when={props.people.length > 0}>
			<ul class="share-people" aria-label="People invited">
				<For each={props.people}>
					{({ email, role }) => (
						<li class="share-person">
							<UserIcon size={18} class="share-person__icon" />
							<span class="share-person__email" title={email}>
								{email}
							</span>
							<Role
								label={`What ${email} can do`}
								role={role}
								together={props.together}
								busy={props.busy}
								onChange={(next) => props.onRole(email, next)}
							/>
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
	role: ShareRole;
	together: boolean;
	busy: boolean;
	onChange: (role: ShareRole | null) => void;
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
								props.onChange("view");
							}}
						>
							Create link
						</button>
					</>
				}
			>
				{(address) => (
					<>
						<p class="hint">
							{props.role === "edit"
								? "Anyone with this link can view it, and change it once signed in."
								: "Anyone with this link can view it, without an account."}
						</p>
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
						<div class="share-link__more">
							<Show when={props.together}>
								<Role
									label="What people with the link can do"
									role={props.role}
									together
									busy={props.busy}
									onChange={props.onChange}
								/>
							</Show>
							<button
								type="button"
								class="button button--quiet button--small"
								disabled={props.busy}
								onClick={() => props.onChange(null)}
							>
								Turn off link
							</button>
						</div>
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
			// The document on screen joins its live room as soon as somebody else can open it.
			void sessions.refresh();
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

const invited = (address: string, role: ShareRole, emailed: boolean) =>
	emailed
		? `${address} can ${role} it now, and has an email with the way there.`
		: `${address} can ${role} it now, but the email could not be sent. Once they sign in, it is on their Files page.`;

const FIELD = "share-email";
const toField = () => document.getElementById(FIELD)?.focus();

function InviteForm(props: {
	busy: boolean;
	together: boolean;
	onInvite: (address: string, role: ShareRole) => Promise<boolean>;
}) {
	const [email, setEmail] = createSignal("");
	const [role, setRole] = createSignal<ShareRole>(props.together ? "edit" : "view");
	const invite = async () => {
		const address = email().trim();
		if (address !== "" && (await props.onInvite(address, role()))) setEmail("");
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
				<Show when={props.together}>
					<Role
						label="What they can do"
						role={role()}
						together
						busy={props.busy}
						onChange={setRole}
					/>
				</Show>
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

/** What the dialog's controls do. */
function createActions(id: string, sharing: ReturnType<typeof createSharing>) {
	const invite = (address: string, role: ShareRole) =>
		sharing.change(
			() => sharingApi.invite(id, address, role),
			({ emailed }) => invited(address, role, emailed),
		);
	const setRole = (address: string, role: ShareRole) =>
		sharing.change(
			() => sharingApi.invite(id, address, role),
			() => `${address} can ${role} it now.`,
		);
	const remove = async (address: string) => {
		await sharing.change(
			() => sharingApi.uninvite(id, address),
			() => `${address} can no longer open it.`,
		);
		toField();
	};
	const setLink = async (role: ShareRole | null) => {
		const had = sharing.now()?.link != null;
		await sharing.change(
			() => sharingApi.setLink(id, role),
			() => {
				if (role === null) return "The link no longer works.";
				return had ? `People with the link can ${role} it now.` : "The link is ready.";
			},
		);
		// The button that was pressed has gone.
		if (role === null || !had) document.querySelector<HTMLElement>(".share-link button")?.focus();
	};
	return { invite, setRole, remove, setLink };
}

/** Who can open a document besides its owner: people invited by address, and anyone with its link. */
export function ShareBody(props: { request: Of<"share"> }) {
	const { id, title, tool } = props.request.document;
	const sharing = createSharing(id);
	onMount(() => void sharing.load());

	const together = canWorkTogether(tool);
	const { invite, setRole, remove, setLink } = createActions(id, sharing);
	const address = (link: Sharing["link"]) =>
		link === null
			? undefined
			: `${location.origin}${sessionHref({ id, tool, viewed: { shared: link.token } })}`;

	return (
		<Frame
			request={props.request}
			title={`Share ${title}`}
			description={
				together
					? "People who can edit work on it with you, at the same time."
					: "People you share it with can view it, but not change it."
			}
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
			<InviteForm busy={sharing.busy()} together={together} onInvite={invite} />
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
							together={together}
							busy={sharing.busy()}
							onRole={(who, role) => void setRole(who, role)}
							onRemove={(who) => void remove(who)}
						/>
						<LinkPart
							address={address(now().link)}
							role={now().link?.role ?? "view"}
							together={together}
							busy={sharing.busy()}
							onChange={(role) => void setLink(role)}
						/>
					</>
				)}
			</Show>
		</Frame>
	);
}
