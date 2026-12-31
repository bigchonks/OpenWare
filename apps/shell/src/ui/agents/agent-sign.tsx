import { Show } from "solid-js";
import { agents } from "../../services/agents/agents.ts";
import { ConnectIcon } from "../icons.tsx";

/** That one of the person's AI apps works in this page now, with a way to stop it. */
export function AgentSign() {
	return (
		<Show when={agents.working()}>
			{(app) => (
				<div class="agent-sign">
					<span class="agent-sign__text" role="status">
						<ConnectIcon size={16} />
						{app()} is working
					</span>
					<button
						type="button"
						class="button button--small button--secondary"
						onClick={() => void agents.stop()}
					>
						Stop<span class="visually-hidden"> {app()}</span>
					</button>
				</div>
			)}
		</Show>
	);
}
