import type { Environment, Release } from "./release.ts";
import type { ReleaseReader, ReleaseSource } from "./store.ts";

// Both wrappers keep values that were read, never the promise of a read. A promise belongs to the
// request that started it: if that request is cancelled, the requests waiting on it would hang.

const CACHE_MS = 5000;

// How long one request's read stands in for the others'. It is a time, not a flag, so a read whose
// request was cancelled holds later reads up no longer than this.
const REFRESH_MS = 2000;

/**
 * Remembers what `read` returned for `ms`. A read that fails falls back on the value before it.
 * While one request reads anew, the others are answered with the value before it rather than
 * reading as well.
 */
export function held<T>(read: () => Promise<T>, ms: number, now: () => number): () => Promise<T> {
	let last: { at: number; value: T } | undefined;
	let refreshingSince: number | undefined;
	/** Whether a value read at `at` answers a request at `time` without another read. */
	const answers = (at: number, time: number) =>
		time - at < ms || (refreshingSince !== undefined && time - refreshingSince < REFRESH_MS);
	return async () => {
		const started = now();
		if (last !== undefined && answers(last.at, started)) return last.value;
		refreshingSince = started;
		try {
			const value = await read();
			// A slow read must not replace what a read that started after it returned.
			if (last === undefined || started >= last.at) last = { at: started, value };
		} catch (error) {
			if (last === undefined) throw error;
		} finally {
			if (refreshingSince === started) refreshingSince = undefined;
		}
		return last.value;
	};
}

/**
 * Keeps each environment's release and the turned-off tools for a few seconds per isolate. Once
 * that time has passed, the next request reads the bucket and the requests that arrive while it
 * does are answered from what was read last. When the bucket cannot be read, requests are answered
 * from what was read last too, and each of them tries the bucket again; only an isolate that has
 * read nothing yet fails, and until its first read returns, every request reads.
 */
export function cached(
	store: ReleaseSource,
	ms: number = CACHE_MS,
	now: () => number = Date.now,
): ReleaseSource {
	const releases = new Map<Environment, () => Promise<Release | null>>();
	const disabled = held(() => store.disabledTools(), ms, now);
	return {
		current(environment) {
			let release = releases.get(environment);
			if (release === undefined) {
				release = held(() => store.current(environment), ms, now);
				releases.set(environment, release);
			}
			return release();
		},
		disabledTools: disabled,
		buildFile: (tool, build, path, range) => store.buildFile(tool, build, path, range),
		buildFileSize: (tool, build, path) => store.buildFileSize(tool, build, path),
	};
}

type StoredReleases = Pick<
	ReleaseReader,
	"currentId" | "release" | "disabledTools" | "buildFile" | "buildFileSize"
>;

/**
 * Reads which release is current every time, and the release itself once: a stored release never
 * changes. So the answer is never older than the bucket, at one small read instead of two.
 */
export function releasesReadOnce(store: StoredReleases): ReleaseSource {
	const known = new Map<Environment, { id: string; release: Release }>();
	return {
		async current(environment) {
			const id = await store.currentId(environment);
			if (id === null) return null;
			const held = known.get(environment);
			if (held?.id === id) return held.release;
			const release = await store.release(environment, id);
			if (release !== null) known.set(environment, { id, release });
			return release;
		},
		disabledTools: () => store.disabledTools(),
		buildFile: (tool, build, path, range) => store.buildFile(tool, build, path, range),
		buildFileSize: (tool, build, path) => store.buildFileSize(tool, build, path),
	};
}
