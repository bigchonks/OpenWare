import { createSignal, Show } from "solid-js";
import { account } from "../../services/account.ts";
import { SHELL } from "../../services/source.ts";
import { toastState } from "../../services/toasts.ts";
import { AgentsCard } from "../agents/agents-card.tsx";
import { CopyIcon } from "../icons.tsx";

/** A line to paste somewhere else, with a button that copies it. */
function Line(props: { label: string; text: string }) {
	let shown: HTMLElement | undefined;
	const [copied, setCopied] = createSignal(false);
	const copy = async () => {
		try {
			await navigator.clipboard.writeText(props.text);
			setCopied(true);
			setTimeout(() => setCopied(false), 2_000);
		} catch {
			if (shown !== undefined) getSelection()?.selectAllChildren(shown);
			toastState.show(SHELL, "Copy the selected text yourself", "info");
		}
	};
	return (
		<div class="connect-line">
			<code ref={shown}>{props.text}</code>
			<button
				type="button"
				class="button button--small button--secondary"
				aria-label={`Copy ${props.label}`}
				onClick={() => void copy()}
			>
				<CopyIcon size={16} />
				{copied() ? "Copied" : "Copy"}
			</button>
		</div>
	);
}

/** How to let an AI app of one's own work in the documents that are open here, at /connect. */
export function ConnectPage() {
	const address = `${location.origin}/mcp`;
	const signedIn = () => account.state().status === "signed-in";
	return (
		<section class="page connect-page" aria-labelledby="connect-heading">
			<header class="page-header">
				<h1 id="connect-heading" tabindex="-1">
					Connect your AI
				</h1>
				<p class="lead">
					Let an AI app you already use, such as Claude Code, work in the documents you have open
					here. You see each change as it is made, and Undo takes it back.
				</p>
			</header>
			<div class="connect-page__cards">
				<section class="card connect-card" aria-labelledby="connect-claude">
					<h2 id="connect-claude" class="card-title">
						Claude Code
					</h2>
					<ol class="connect-steps">
						<li>
							Run this once in a terminal:
							<Line
								label="the first command"
								text={`claude mcp add --scope user --transport http openware ${address}`}
							/>
						</li>
						<li>
							Then sign in. Your browser asks whether Claude Code may work in your documents:
							<Line label="the second command" text="claude mcp login openware" />
						</li>
						<li>
							Open a document here, and ask Claude Code for something, such as “Add a title to the
							document I have open and make it bold”.
						</li>
					</ol>
				</section>
				<section class="card connect-card" aria-labelledby="connect-other">
					<h2 id="connect-other" class="card-title">
						Another AI app
					</h2>
					<p>Any app that takes a remote MCP server works. Add one with this address:</p>
					<Line label="the address" text={address} />
				</section>
				<section class="card connect-card" aria-labelledby="connect-terms">
					<h2 id="connect-terms" class="card-title">
						What it can do
					</h2>
					<ul class="connect-list">
						<li>Read and change the documents you have open, and open others from your account.</li>
						<li>Nothing while no Openware page of yours is open.</li>
						<li>It asks you first, here, before it prints, sends or closes a document.</li>
						<li>The bar above the document shows when it works, with a button to stop it.</li>
						<li>
							It uses your own AI, not your Openware credits. What it reads goes to the company that
							runs that AI.
						</li>
					</ul>
				</section>
				<Show when={signedIn() && account.agentsOn()}>
					<AgentsCard onConnectPage />
				</Show>
			</div>
		</section>
	);
}
