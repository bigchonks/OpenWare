import { createSignal, type JSX, Show } from "solid-js";
import { formatCount, formatRenewal } from "../../format.ts";
import { account } from "../../services/account.ts";
import { programWindow } from "../../services/desktop-window.ts";
import { AgentsCard } from "../agents/agents-card.tsx";
import { ArrowRightIcon, AssistantIcon, CloudIcon } from "../icons.tsx";
import { Link } from "../link.tsx";
import { meterTone, StorageMeter } from "../storage-meter.tsx";
import { Avatar } from "./avatar.tsx";
import { OpenwareAppCard } from "./openware-app-card.tsx";
import { FormError, failureMessage } from "./sign-in.tsx";
import { SignInMethodsCard } from "./sign-in-methods.tsx";
import { YourDataCard } from "./your-data.tsx";

type Run = (action: () => Promise<void>) => void;

/** The account's actions run one at a time: `busy` is true while one does. */
interface Actions {
	busy: boolean;
	run: Run;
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

function CreditsCard() {
	return (
		<AccountCard id="credits-heading" title="Credits" icon={<AssistantIcon />}>
			<Show
				when={account.state().credits}
				fallback={<p class="muted">Your credits are not available right now.</p>}
			>
				{(credits) => (
					<div class="storage-meter">
						<p class="storage-meter__numbers">
							<span class="storage-meter__used">{formatCount(credits().left)}</span>
							<span class="storage-meter__limit">
								{" "}
								of {formatCount(credits().limit)} left this month
							</span>
						</p>
						<progress
							value={credits().left}
							max={Math.max(1, credits().limit)}
							aria-label="Credits left"
							data-tone={meterTone(1 - credits().left / Math.max(1, credits().limit))}
						/>
						<p class="storage-meter__free">New credits on {formatRenewal(credits().renewsAt)}</p>
					</div>
				)}
			</Show>
			<p class="account-card__text">
				AI features such as the assistant use credits: longer work uses more. Credits you do not use
				are not carried over.
			</p>
		</AccountCard>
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
			<Link href="/files" class="arrow-link account-card__link">
				See your files
				<ArrowRightIcon />
			</Link>
		</AccountCard>
	);
}

/** Signed in: profile, credits, cloud storage, sign-in methods, the Openware app and the data. */
export function AccountDetails() {
	const [error, setError] = createSignal<string | null>(null);
	const [busy, setBusy] = createSignal(false);
	// The buttons only look disabled while an action runs: a disabled button would drop keyboard focus.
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
			<CreditsCard />
			<CloudStorageCard />
			<SignInMethodsCard busy={busy()} run={run} />
			<OpenwareAppCard busy={busy()} run={run} />
			<Show when={account.agentsOn()}>
				<AgentsCard />
			</Show>
			{/* A desktop window downloads through its program, so there the website's page has this. */}
			<Show when={programWindow() === null}>
				<YourDataCard />
			</Show>
		</div>
	);
}
