import { createEffect, createSignal, on, onCleanup } from "solid-js";
import { type Connection, describeFailure } from "./errors.ts";

export const REFRESH_MS = 10_000;

export interface Polled<T> {
	value: () => T | null;
	error: () => string | null;
	loading: () => boolean;
	updatedAt: () => Date | null;
	refresh: () => Promise<void>;
}

/**
 * Loads `fetcher` now, whenever the connection or `key` changes, and every 10 seconds. Answers
 * from a superseded load are dropped. A failed refresh keeps the last value and reports the error.
 */
export function createPolled<T>(
	connection: () => Connection,
	fetcher: (connection: Connection) => Promise<T>,
	key: () => unknown = () => null,
): Polled<T> {
	const [value, setValue] = createSignal<T | null>(null);
	const [error, setError] = createSignal<string | null>(null);
	const [loading, setLoading] = createSignal(false);
	const [updatedAt, setUpdatedAt] = createSignal<Date | null>(null);
	let generation = 0;

	async function refresh(): Promise<void> {
		const current = connection();
		const id = ++generation;
		setLoading(true);
		try {
			const next = await fetcher(current);
			if (id !== generation) return;
			setValue(() => next);
			setError(null);
			setUpdatedAt(new Date());
		} catch (failure) {
			if (id !== generation) return;
			setError(describeFailure(failure, current));
		} finally {
			if (id === generation) setLoading(false);
		}
	}

	createEffect(
		on([connection, key], () => {
			setValue(null);
			setError(null);
			void refresh();
		}),
	);
	const timer = setInterval(() => {
		if (!loading()) void refresh();
	}, REFRESH_MS);
	onCleanup(() => clearInterval(timer));

	return { value, error, loading, updatedAt, refresh };
}
