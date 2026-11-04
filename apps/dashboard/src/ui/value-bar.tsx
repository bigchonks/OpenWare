import { barPercent, formatNumber } from "../format.ts";

export function ValueBar(props: { value: number; max?: number; label?: string }) {
	return (
		<span class="value-bar">
			<span class="value-bar__number">{props.label ?? formatNumber(props.value)}</span>
			<span class="value-bar__track" aria-hidden="true">
				<span
					class="value-bar__fill"
					style={{ "inline-size": `${barPercent(props.value, props.max)}%` }}
				/>
			</span>
		</span>
	);
}
