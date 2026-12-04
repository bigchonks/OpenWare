import { createResource, createSignal, For, Index, type JSX, Show } from "solid-js";
import { formatDay } from "../../format.ts";
import { account, type PasskeyInfo } from "../../services/account.ts";
import { modalState } from "../../services/modal.ts";
import { SHELL } from "../../services/source.ts";
import { focusAfterRemoval } from "../focus.ts";
import { ArrowRightIcon, CloudIcon, KeyIcon, LifebuoyIcon, PlusIcon } from "../icons.tsx";
import { Link } from "../link.tsx";
import { LoadError } from "../load-error.tsx";
import { Loading } from "../loading.tsx";
import { StorageMeter } from "../storage-meter.tsx";
import { Avatar } from "./avatar.tsx";
import { OpenwareAppCard } from "./openware-app-card.tsx";
import { FormError, failureMessage } from "./sign-in.tsx";
import { SignInMethodsCard } from "./sign-in-methods.tsx";

const RECOVERY_CODES = 10;

type Run = (action: () => Promise<void>) => void;

/** The account's actions run one at a time: `busy` is true while one does. */
interface Actions {
	busy: boolean;
	run: Run;
}

function confirm(title: string, message: string, label: string): Promise<boolean> {
	return modalState.open({
		kind: "confirm",
		source: SHELL,
		request: { title, message, confirmLabel: label, tone: "danger" },
	});
}

function AccountCard(props: {
	id: string;
	title: string;
	icon: JSX.Element;
	action?: JSX.Element;
	class?: string;
	children: JSX.Element;
}) {
	return (
		<section class={`card account-card ${props.class ?? ""}`} aria-labelledby={props.id}>
			<header class="account-card__header">
				<h2 id={props.id} class="card-title">
					{props.icon}
					{props.title}
				</h2>
				{props.action}
			</header>
			{props.children}
		</section>
	);
}

function ProfileCard(props: Actions) {
	const user = () => account.state().user;
	return (
		<section class="card profile-card" aria-labelledby="account-heading">
			<Avatar name={user()?.displayName ?? ""} />
			<div class="profile-card__text">
				<h2 id="account-heading">{user()?.displayName}</h2>
				<p class="profile-card__plan">
					<span class="badge badge--accent">
						{user()?.plan === "openware" ? "Openware plan" : "Free plan"}
					</span>
				</p>
			</div>
			<button
				type="button"
				class="button button--secondary"
				aria-disabled={props.busy}
				onClick={() => props.run(account.signOut)}
			>
				Sign out
			</button>
		</section>
	);
}

function CloudStorageCard() {
	return (
		<AccountCard id="cloud-storage-heading" title="Cloud storage" icon={<CloudIcon />}>
			<Show
				when={account.state().storage}
				fallback={<p class="muted">Storage use is not available right now.</p>}
			>
				{(storage) => (
					<StorageMeter used={storage().used} limit={storage().limit} label="Cloud storage used" />
				)}
			</Show>
			<Link href="/files?tab=cloud" class="arrow-link account-card__link">
				See your cloud files
				<ArrowRightIcon />
			</Link>
		</AccountCard>
	);
}

function RecoveryCodesCard(props: Actions & { onNewCodes: (codes: string[]) => void }) {
	const left = () => account.state().recoveryCodesLeft;
	const replace = () =>
		props.run(async () => {
			const confirmed = await confirm(
				"New recovery codes",
				"Make 10 new codes? Your current codes will stop working.",
				"Make new codes",
			);
			if (confirmed) props.onNewCodes(await account.newRecoveryCodes());
		});
	return (
		<AccountCard id="codes-left-heading" title="Recovery codes" icon={<LifebuoyIcon />}>
			<p class="account-card__text">
				Each code signs you in once if you lose every other way to sign in.
			</p>
			<div class="codes-left">
				<span class="codes-left__dots" aria-hidden="true">
					<Index each={Array.from({ length: RECOVERY_CODES })}>
						{(_, index) => <span data-used={index >= left() ? "" : undefined} />}
					</Index>
				</span>
				<span class="codes-left__count">
					{left()} of {RECOVERY_CODES} unused.
				</span>
			</div>
			{/* An address or a Google account also gets the user back in, so only a passkey account is warned. */}
			<Show when={left() <= 3 && account.state().email === null && account.state().google === null}>
				<p class="notice notice--warning">Running low. Make new codes and keep them safe.</p>
			</Show>
			<button
				type="button"
				class="button button--secondary account-card__action"
				aria-disabled={props.busy}
				onClick={replace}
			>
				Make new codes
			</button>
		</AccountCard>
	);
}

function PasskeyRow(props: {
	passkey: PasskeyInfo;
	number: number;
	removable: boolean;
	busy: boolean;
	onRemove: () => void;
}) {
	const lastUsed = () => {
		const at = props.passkey.lastUsedAt;
		return at === null ? "" : ` · Last used ${formatDay(at)}`;
	};
	return (
		<li class="key-row">
			<span class="icon-chip">
				<KeyIcon size={18} />
			</span>
			<span class="key-row__text">
				<span class="key-row__name">Passkey {props.number}</span>
				<span class="key-row__meta">
					Added {formatDay(props.passkey.createdAt)}
					{lastUsed()}
				</span>
			</span>
			<Show when={props.removable}>
				<button
					type="button"
					class="button button--small button--quiet key-row__remove"
					aria-disabled={props.busy}
					onClick={() => props.onRemove()}
				>
					Remove<span class="visually-hidden"> passkey {props.number}</span>
				</button>
			</Show>
		</li>
	);
}

function PasskeysCard(props: Actions) {
	const [keys, { refetch }] = createResource(() => account.passkeys().catch(() => null));
	const list = () => keys() ?? [];
	const add = () =>
		props.run(async () => {
			await account.addPasskey();
			await refetch();
		});
	const remove = (id: string) =>
		props.run(async () => {
			if (!(await confirm("Remove passkey", "Remove this passkey?", "Remove"))) return;
			const index = list().findIndex((passkey) => passkey.id === id);
			await account.removePasskey(id);
			await refetch();
			// A passkey that is the last way to sign in has no Remove button, so focus then goes to
			// Add a passkey.
			focusAfterRemoval(".key-row__remove", index, "#add-passkey");
		});
	return (
		<AccountCard
			id="passkeys-heading"
			title="Passkeys"
			icon={<KeyIcon />}
			class="account-card--wide"
			action={
				<button
					type="button"
					id="add-passkey"
					class="button button--small button--secondary"
					aria-disabled={props.busy}
					onClick={add}
				>
					<PlusIcon />
					Add a passkey
				</button>
			}
		>
			<p class="account-card__text">
				A passkey signs you in with your fingerprint, face or screen lock. Add one on each device
				you use.
			</p>
			<Show
				when={keys.state === "ready" || keys.state === "refreshing"}
				fallback={<Loading label="Loading passkeys..." />}
			>
				<Show
					when={keys() !== null}
					fallback={
						<LoadError message="Your passkeys could not be loaded." onRetry={() => refetch()} />
					}
				>
					<Show when={list().length > 0} fallback={<p class="muted">No passkeys yet.</p>}>
						<ul class="row-list">
							<For each={list()}>
								{(passkey, index) => (
									<PasskeyRow
										passkey={passkey}
										number={index() + 1}
										removable={
											list().length > 1 ||
											account.state().hasPassword ||
											account.state().google !== null
										}
										busy={props.busy}
										onRemove={() => remove(passkey.id)}
									/>
								)}
							</For>
						</ul>
					</Show>
				</Show>
			</Show>
		</AccountCard>
	);
}

/** Signed in: profile, cloud storage, recovery codes, sign-in methods, the Openware app and passkeys. */
export function AccountDetails(props: { onNewCodes: (codes: string[]) => void }) {
	const [error, setError] = createSignal<string | null>(null);
	const [busy, setBusy] = createSignal(false);
	// A second press while an action runs would queue a second confirmation or passkey prompt. The
	// buttons only look disabled meanwhile: a disabled button would drop keyboard focus, and
	// cancelling has to leave it on the button that was pressed.
	const run: Run = async (action) => {
		if (busy()) return;
		setBusy(true);
		setError(null);
		try {
			await action();
		} catch (failure) {
			setError(failureMessage(failure));
		} finally {
			setBusy(false);
		}
	};
	return (
		<div class="account-layout">
			<FormError message={error()} />
			<ProfileCard busy={busy()} run={run} />
			<CloudStorageCard />
			<RecoveryCodesCard busy={busy()} run={run} onNewCodes={props.onNewCodes} />
			<SignInMethodsCard busy={busy()} run={run} />
			<OpenwareAppCard busy={busy()} run={run} />
			<PasskeysCard busy={busy()} run={run} />
		</div>
	);
}
