import type { Rollout } from "../api.ts";

export function RolloutPanel(props: { rollout: Rollout }) {
	return (
		<dl class="facts">
			<dt>Status</dt>
			<dd>
				<span class={`badge badge--${props.rollout.status}`}>{props.rollout.status}</span>
			</dd>
			<dt>Message</dt>
			<dd>{props.rollout.message || "-"}</dd>
		</dl>
	);
}
