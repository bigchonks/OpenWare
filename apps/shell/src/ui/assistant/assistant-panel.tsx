import { onCleanup, onMount, Show } from "solid-js";
import { conversation } from "../../services/assistant/conversation.ts";
import { assistantPanel } from "../../services/assistant/panel.ts";
import { AssistantIcon, CloseIcon, PlusIcon } from "../icons.tsx";
import { AssistantNotice, Composer } from "./composer.tsx";
import { TranscriptView } from "./transcript.tsx";

const FIELD = "#assistant-panel .composer__field";

/** Shows or hides the assistant beside the app. */
export function AssistantToggle(props: { class?: string }) {
	return (
		<button
			type="button"
			class={`button button--quiet assistant-toggle ${props.class ?? ""}`}
			aria-controls="assistant-panel"
			aria-expanded={assistantPanel.open()}
			title="Assistant (Ctrl+J)"
			onClick={assistantPanel.toggle}
		>
			<AssistantIcon size={18} />
			<span class="assistant-toggle__label">Assistant</span>
		</button>
	);
}

/** Ctrl+J, or Command+J on a Mac, shows and hides the assistant wherever `on` says it can show. */
export function watchAssistantKey(shows: () => boolean): void {
	const onKeyDown = (event: KeyboardEvent) => {
		const held = (event.ctrlKey || event.metaKey) && !event.altKey && !event.shiftKey;
		if (!held || event.key.toLowerCase() !== "j" || !shows()) return;
		event.preventDefault();
		assistantPanel.toggle();
	};
	document.addEventListener("keydown", onKeyDown);
	onCleanup(() => document.removeEventListener("keydown", onKeyDown));
}

/** The assistant beside the app on screen, with the conversation as it was on Home. */
export function AssistantPanel() {
	return (
		<Show when={assistantPanel.open()}>
			<OpenPanel />
		</Show>
	);
}

function OpenPanel() {
	onMount(() => document.querySelector<HTMLElement>(FIELD)?.focus());
	return (
		<aside
			id="assistant-panel"
			class="assistant-panel"
			aria-label="Assistant"
			onKeyDown={(event) => {
				if (event.key === "Escape") assistantPanel.setOpen(false);
			}}
		>
			<header class="assistant-panel__head">
				<h2>Assistant</h2>
				<Show when={conversation.turns.length > 0}>
					<button
						type="button"
						class="button button--quiet button--icon button--small"
						aria-label="New conversation"
						title="New conversation"
						onClick={() => {
							conversation.clear();
							document.querySelector<HTMLElement>(FIELD)?.focus();
						}}
					>
						<PlusIcon size={18} />
					</button>
				</Show>
				<button
					type="button"
					class="button button--quiet button--icon button--small"
					aria-label="Close assistant"
					title="Close assistant"
					onClick={() => assistantPanel.setOpen(false)}
				>
					<CloseIcon size={18} />
				</button>
			</header>
			<Show
				when={conversation.turns.length > 0}
				fallback={
					<div class="assistant-panel__empty">
						<p>Ask about what you have open, or say what to change.</p>
					</div>
				}
			>
				<TranscriptView />
			</Show>
			<Composer placeholder="Ask, or say what to change" />
			<AssistantNotice />
		</aside>
	);
}
