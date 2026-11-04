import { createEffect, createSignal, on, onCleanup } from "solid-js";
import {
	type Connection,
	type Controls,
	type Dashboard,
	getControls,
	getDashboard,
	getScores,
	type Scores,
} from "./api.ts";
import { describeFailure } from "./errors.ts";

export const REFRESH_MS = 10_000;

export interface Snapshot {
	scores: Scores | null;
	controls: Controls | null;
	dashboard: Dashboard | null;
	publicError: string | null;
	adminError: string | null;
	updatedAt: Date | null;
}

const EMPTY: Snapshot = {
	scores: null,
	controls: null,
	dashboard: null,
	publicError: null,
	adminError: null,
	updatedAt: null,
};

function settledValue<T>(result: PromiseSettledResult<T>): T | null {
	return result.status === "fulfilled" ? result.value : null;
}

function failureOf<T>(result: PromiseSettledResult<T>, baseUrl: string): string | null {
	return result.status === "rejected" ? describeFailure(result.reason, baseUrl) : null;
}

export function createSnapshot(connection: () => Connection) {
	const [snapshot, setSnapshot] = createSignal<Snapshot>(EMPTY);
	const [loading, setLoading] = createSignal(false);
	let generation = 0;

	async function refresh(): Promise<void> {
		const current = connection();
		const id = ++generation;
		setLoading(true);
		const [scores, controls, dashboard] = await Promise.allSettled([
			getScores(current),
			getControls(current),
			current.token === "" ? Promise.resolve(null) : getDashboard(current),
		]);
		if (id !== generation) return;
		const publicError = failureOf(scores, current.baseUrl) ?? failureOf(controls, current.baseUrl);
		setSnapshot((previous) => ({
			scores: settledValue(scores),
			controls: settledValue(controls),
			dashboard: settledValue(dashboard),
			publicError,
			adminError: failureOf(dashboard, current.baseUrl),
			updatedAt: publicError === null ? new Date() : previous.updatedAt,
		}));
		setLoading(false);
	}

	createEffect(
		on(connection, () => {
			setSnapshot(EMPTY);
			void refresh();
		}),
	);
	const timer = setInterval(() => {
		if (!loading()) void refresh();
	}, REFRESH_MS);
	onCleanup(() => clearInterval(timer));

	return { snapshot, loading, refresh };
}
