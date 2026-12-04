import { chmodSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { delimiter, join } from "node:path";
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { recordOutput, stopRecorders } from "./devices.ts";

// A stand-in for PulseAudio's parec, first on the PATH: FAKE_PAREC picks what it does.
const PAREC = `#!/bin/sh
case "$FAKE_PAREC" in
	refused) echo "Stream error: No such entity" >&2; exit 1 ;;
	silent) echo $$ > "$FAKE_PAREC_PID"; exec sleep 30 ;;
	*) echo $$ > "$FAKE_PAREC_PID"; printf '\\000\\100\\000\\300\\000\\100\\000\\300'; exec sleep 30 ;;
esac
`;

const folder = mkdtempSync(join(tmpdir(), "openware-parec-"));
const pidFile = join(folder, "pid");
const path = process.env.PATH;

function alive(pid: number): boolean {
	try {
		process.kill(pid, 0);
		return true;
	} catch {
		return false;
	}
}

const recorderPid = () => Number(readFileSync(pidFile, "utf8"));

describe.skipIf(process.platform === "win32")("recordOutput", () => {
	beforeAll(() => {
		writeFileSync(join(folder, "parec"), PAREC);
		chmodSync(join(folder, "parec"), 0o755);
		process.env.PATH = `${folder}${delimiter}${path}`;
		process.env.FAKE_PAREC_PID = pidFile;
	});
	afterEach(() => {
		stopRecorders();
		rmSync(pidFile, { force: true });
	});
	afterAll(() => {
		process.env.PATH = path;
		delete process.env.FAKE_PAREC;
		delete process.env.FAKE_PAREC_PID;
		rmSync(folder, { recursive: true, force: true });
	});

	it("returns what was played when stopped", async () => {
		process.env.FAKE_PAREC = "plays";
		const recording = await recordOutput();
		const audio = await recording.stop();
		expect([audio.sampleRate, audio.channels.length]).toEqual([44100, 2]);
		expect(audio.channels.map((channel) => [...channel])).toEqual([
			[0.5, 0.5],
			[-0.5, -0.5],
		]);
		expect(alive(recorderPid())).toBe(false);
	});

	it("says why when parec ends before any audio arrives", async () => {
		process.env.FAKE_PAREC = "refused";
		await expect(recordOutput()).rejects.toThrow(
			"parec ended before any audio arrived (1): Stream error: No such entity",
		);
	}, 5000);

	it("ends a recorder that a test left running", async () => {
		process.env.FAKE_PAREC = "plays";
		await recordOutput();
		const pid = recorderPid();
		expect(alive(pid)).toBe(true);
		stopRecorders();
		await vi.waitFor(() => expect(alive(pid)).toBe(false));
	});

	it("ends a recorder that is still waiting for its first audio", async () => {
		process.env.FAKE_PAREC = "silent";
		const starting = recordOutput();
		await vi.waitFor(() => expect(alive(recorderPid())).toBe(true));
		const pid = recorderPid();
		stopRecorders();
		await expect(starting).rejects.toThrow("parec ended before any audio arrived (SIGKILL)");
		expect(alive(pid)).toBe(false);
	}, 5000);
});
