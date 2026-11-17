import { batch, createEffect, createSignal, on, onCleanup } from "solid-js";
import { type Connection, describeFailure } from "./errors.ts";

export const REFRESH_MS = 10_000;

export interface Polled<T> {
	value: () => T | null;
	error: () => string | null;
	loading: () => boolean;
	updatedAt: () => Date | null;
	/** False while the resource is switched off: nothing is requested and there is no value. */
	enabled: () => boolean;
	/** False once the value is settled, so the timer leaves it alone. */
	polling: () => boolean;
	refresh: () => Promise<void>;
}

export interface PolledOptions<T> {
	/** A change reloads the resource, as a change of connection does. */
	key?: () => unknown;
	/** Keep showing the previous key's value until the new key's has loaded. */
	keepValueAcrossKeys?: boolean;
	/** While false nothing is requested, for example an owner endpoint without its token. */
	enabled?: () => boolean;
	/**
	 * True for a value that is not expected to change again; the timer then stops refreshing it,
	 * and `refresh` still reloads it.
	 */
	settled?: (value: T) => boolean;
}

const sameTarget = (a: Connection, b: Connection) => a.baseUrl === b.baseUrl && a.token === b.token;

/**
 * Calls `load` every interval while `due()` holds and the tab is visible. A hidden tab loads
 * nothing; shown again, it loads at once if an interval has passed since `startedAt()`.
 */
function pollWhileVisible(due: () => boolean, startedAt: () => number, load: () => void): void {
	const timer = setInterval(() => {
		if (due() && !document.hidden) load();
	}, REFRESH_MS);
	const onVisibility = () => {
		if (due() && !document.hidden && Date.now() - startedAt() >= REFRESH_MS) load();
	};
	document.addEventListener("visibilitychange", onVisibility);
	onCleanup(() => {
		clearInterval(timer);
		document.removeEventListener("visibilitychange", onVisibility);
	});
}

/**
 * Loads `fetcher` now, whenever the connection or `key` changes, and every 10 seconds while the
 * tab is visible. Answers from a superseded load are dropped. A failed refresh keeps the last
 * value and reports the error. An answer equal to the last one keeps the last value's identity,
 * so nothing that renders it is rebuilt.
 */
export function createPolled<T>(
	connection: () => Connection,
	fetcher: (connection: Connection) => Promise<T>,
	options: PolledOptions<T> = {},
): Polled<T> {
	const key = options.key ?? (() => null);
	const enabled = options.enabled ?? (() => true);
	const [value, setValue] = createSignal<T | null>(null);
	const [error, setError] = createSignal<string | null>(null);
	const [loading, setLoading] = createSignal(false);
	const [updatedAt, setUpdatedAt] = createSignal<Date | null>(null);
	const [settled, setSettled] = createSignal(false);
	let generation = 0;
	let serialized: string | undefined;
	let startedAt = 0;

	function clear(): void {
		serialized = undefined;
		setValue(null);
		setUpdatedAt(null);
	}

	async function refresh(): Promise<void> {
		if (!enabled()) return;
		const current = connection();
		const id = ++generation;
		startedAt = Date.now();
		setLoading(true);
		try {
			const next = await fetcher(current);
			if (id !== generation) return;
			const text = JSON.stringify(next);
			batch(() => {
				if (text !== serialized) {
					serialized = text;
					setValue(() => next);
				}
				setSettled(options.settled?.(next) ?? false);
				setError(null);
				setUpdatedAt(new Date());
			});
		} catch (failure) {
			if (id !== generation) return;
			setError(describeFailure(failure, current));
		} finally {
			if (id === generation) setLoading(false);
		}
	}

	createEffect(
		on([connection, key, enabled], ([target, nextKey, isEnabled], previous) => {
			const sameConnection = previous !== undefined && sameTarget(previous[0], target);
			const sameKey = previous !== undefined && previous[1] === nextKey;
			const keep = sameConnection && (sameKey || options.keepValueAcrossKeys === true);
			if (!isEnabled || !keep) clear();
			setError(null);
			setSettled(false);
			if (isEnabled) {
				void refresh();
			} else {
				generation += 1;
				setLoading(false);
			}
		}),
	);

	const polling = () => enabled() && !settled();
	pollWhileVisible(
		() => polling() && !loading(),
		() => startedAt,
		() => void refresh(),
	);
	// An answer still on its way when the owner is disposed is dropped.
	onCleanup(() => {
		generation += 1;
	});

	return { value, error, loading, updatedAt, enabled, polling, refresh };
}
