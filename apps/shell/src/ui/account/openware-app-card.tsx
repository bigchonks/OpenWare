import { createResource, For, Show } from "solid-js";
import { formatDay } from "../../format.ts";
import { type AppSession, appSignIn } from "../../services/app-sign-in.ts";
import { SHELL } from "../../services/source.ts";
import { toastState } from "../../services/toasts.ts";
import { focusAfterRemoval } from "../focus.ts";
import { DeviceIcon } from "../icons.tsx";
import { LoadError } from "../load-error.tsx";
import { Loading } from "../loading.tsx";

function AppRow(props: { session: AppSession; busy: boolean; onSignOut: () => void }) {
	return (
		<li class="key-row">
			<span class="icon-chip">
				<DeviceIcon size={18} />
			</span>
			<span class="key-row__text">
				<span class="key-row__name">{props.session.device}</span>
				<span class="key-row__meta">Signed in {formatDay(props.session.createdAt)}</span>
			</span>
			<button
				type="button"
				class="button button--small button--quiet app-row__sign-out"
				aria-disabled={props.busy}
				onClick={() => props.onSignOut()}
			>
				Sign out<span class="visually-hidden"> the Openware app on {props.session.device}</span>
			</button>
		</li>
	);
}

/** The computers on which the Openware app is signed in to the account. Each can be signed out. */
export function OpenwareAppCard(props: {
	busy: boolean;
	run: (action: () => Promise<void>) => void;
}) {
	const [sessions, { refetch, mutate }] = createResource(() =>
		appSignIn.sessions().catch(() => null),
	);
	const list = () => sessions() ?? [];
	const signOut = (session: AppSession) =>
		props.run(async () => {
			const index = list().indexOf(session);
			await appSignIn.signOut(session.id);
			mutate(list().filter((other) => other.id !== session.id));
			toastState.show(SHELL, `The Openware app on ${session.device} was signed out`);
			focusAfterRemoval(".app-row__sign-out", index, "#openware-app-heading");
		});
	return (
		<section class="card account-card account-card--wide" aria-labelledby="openware-app-heading">
			<header class="account-card__header">
				<h2 id="openware-app-heading" class="card-title">
					<DeviceIcon />
					Openware app
				</h2>
			</header>
			<Show
				when={sessions.state === "ready" || sessions.state === "refreshing"}
				fallback={<Loading label="Loading where the Openware app is signed in..." />}
			>
				<Show
					when={sessions() !== null}
					fallback={
						<LoadError
							message="Where the Openware app is signed in could not be loaded."
							onRetry={() => refetch()}
						/>
					}
				>
					<Show
						when={list().length > 0}
						fallback={<p class="muted">The Openware app is not signed in on any computer.</p>}
					>
						<p class="account-card__text">
							The Openware app is signed in to this account on these computers.
						</p>
						<ul class="row-list">
							<For each={list()}>
								{(session) => (
									<AppRow session={session} busy={props.busy} onSignOut={() => signOut(session)} />
								)}
							</For>
						</ul>
					</Show>
				</Show>
			</Show>
		</section>
	);
}
