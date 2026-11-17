import { focusAfterReplacement } from "./focus.ts";
import { RefreshIcon } from "./icons.tsx";

/**
 * Stands in for content that could not be loaded, with a way to load it again. `onRetry` returns
 * the load's promise, so focus can follow once the content has taken the button's place.
 */
export function LoadError(props: { message: string; retryLabel?: string; onRetry: () => unknown }) {
	let wrapper: HTMLDivElement | undefined;
	const retry = () => {
		// The wrapper leaves the page with the button, so its place is noted before the load.
		const place = wrapper?.parentElement ?? null;
		const followFocus = () => {
			if (wrapper?.isConnected !== true) focusAfterReplacement(place);
		};
		Promise.resolve(props.onRetry()).then(followFocus, followFocus);
	};
	return (
		<div class="load-error" ref={wrapper}>
			<p role="alert">{props.message}</p>
			<button type="button" class="button button--secondary" onClick={retry}>
				<RefreshIcon />
				{props.retryLabel ?? "Try again"}
			</button>
		</div>
	);
}
