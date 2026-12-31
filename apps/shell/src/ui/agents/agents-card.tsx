import type { AgentConnection } from "@openware/platform/agent-messages";
import { createResource, createSignal, For, Show } from "solid-js";
import { formatDay } from "../../format.ts";
import { agentApi } from "../../services/agents/agent-api.ts";
import { agents } from "../../services/agents/agents.ts";
import { SHELL } from "../../services/source.ts";
import { toastState } from "../../services/toasts.ts";
import { FormError, failureMessage } from "../account/sign-in.tsx";
import { focusAfterRemoval } from "../focus.ts";
import { ArrowRightIcon, ConnectIcon } from "../icons.tsx";
import { Link } from "../link.tsx";
import { LoadError } from "../load-error.tsx";
import { Loading } from "../loading.tsx";

const dayOf = (time: number) => formatDay(new Date(time).toISOString());

function AgentRow(props: { app: AgentConnection; busy: boolean; onDisconnect: () => void }) {
	return (
		<li class="key-row">
			<span class="icon-chip">
				<ConnectIcon size={18} />
			</span>
			<span class="key-row__text">
				<span class="key-row__name">{props.app.name}</span>
				<span class="key-row__meta">
					Connected {dayOf(props.app.created)}, last used {dayOf(props.app.used)}
				</span>
			</span>
			<button
				type="button"
				class="button button--small button--quiet agent-row__disconnect"
				aria-disabled={props.busy}
				onClick={() => props.onDisconnect()}
			>
				Disconnect<span class="visually-hidden"> {props.app.name}</span>
			</button>
		</li>
	);
}

/** The person's AI apps that may work in their open documents. Each can be disconnected, and all paused. */
export function AgentsCard(props: { onConnectPage?: boolean }) {
	const [found, { refetch }] = createResource(() => agentApi.connections().catch(() => null));
	const [busy, setBusy] = createSignal(false);
	const [error, setError] = createSignal<string | null>(null);
	const list = () => found.latest?.connections ?? [];
	const paused = () => found.latest?.paused === true;
	// The buttons only look disabled while a step runs: a disabled button would drop keyboard focus.
	const run = async (step: () => Promise<unknown>, done: string) => {
		if (busy()) return;
		setBusy(true);
		setError(null);
		try {
			await step();
			toastState.show(SHELL, done);
			await refetch();
		} catch (failure) {
			setError(failureMessage(failure));
		} finally {
			setBusy(false);
		}
	};
	const disconnect = async (app: AgentConnection) => {
		const index = list().indexOf(app);
		await run(() => agentApi.disconnect(app.id), `${app.name} was disconnected`);
		agents.changed();
		focusAfterRemoval(".agent-row__disconnect", index, "#agents-heading");
	};
	const pause = () => {
		const next = !paused();
		void run(
			() => agentApi.pause(next),
			next ? "Your AI apps are paused" : "Your AI apps can work again",
		);
	};
	return (
		<section class="card account-card account-card--wide" aria-labelledby="agents-heading">
			<header class="account-card__header">
				<h2 id="agents-heading" class="card-title">
					<ConnectIcon />
					Your AI apps
				</h2>
				<Show when={list().length > 0}>
					<button
						type="button"
						class="button button--small button--secondary"
						aria-disabled={busy()}
						onClick={pause}
					>
						{paused() ? "Let them work" : "Pause all"}
					</button>
				</Show>
			</header>
			<FormError message={error()} />
			<Show
				when={found.latest !== undefined}
				fallback={<Loading label="Loading your AI apps..." />}
			>
				<Show
					when={found.latest !== null}
					fallback={
						<LoadError message="Your AI apps could not be loaded." onRetry={() => void refetch()} />
					}
				>
					<p class="account-card__text">
						{list().length === 0
							? "None is connected."
							: paused()
								? "They are paused and can do nothing here."
								: "These can read and change the documents you have open."}
					</p>
					<ul class="row-list">
						<For each={list()}>
							{(app) => (
								<AgentRow app={app} busy={busy()} onDisconnect={() => void disconnect(app)} />
							)}
						</For>
					</ul>
				</Show>
			</Show>
			<Show when={!props.onConnectPage}>
				<Link href="/connect" class="arrow-link account-card__link">
					Connect an AI app
					<ArrowRightIcon />
				</Link>
			</Show>
		</section>
	);
}
