import { Show } from "solid-js";
import { formatBytes } from "../format.ts";

/** The bar colour for a share of a quota: amber from 80%, red from 95%. */
export function meterTone(share: number): "warning" | "danger" | undefined {
	if (share >= 0.95) return "danger";
	return share >= 0.8 ? "warning" : undefined;
}

/** Used space as numbers and a bar that turns amber, then red, as it fills. */
export function StorageMeter(props: {
	used: number;
	limit: number;
	label: string;
	compact?: boolean;
}) {
	const share = () => (props.limit > 0 ? props.used / props.limit : 0);
	return (
		<div class={props.compact === true ? "storage-meter storage-meter--compact" : "storage-meter"}>
			<p class="storage-meter__numbers">
				<span class="storage-meter__used">{formatBytes(props.used)}</span>
				<span class="storage-meter__limit"> of {formatBytes(props.limit)} used</span>
			</p>
			<progress
				value={props.used}
				max={props.limit}
				aria-label={props.label}
				data-tone={meterTone(share())}
			/>
			<Show when={props.compact !== true}>
				<p class="storage-meter__free">{formatBytes(Math.max(0, props.limit - props.used))} free</p>
			</Show>
		</div>
	);
}
