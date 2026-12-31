import { expect, it, vi } from "vitest";
import { createFakePlatform } from "./testing/index.ts";

const sound = (at: number) => ({ samples: Float32Array.of(0.5, -0.5), at });

it("hears the microphone from when recording starts until it stops", async () => {
	const platform = createFakePlatform();
	const { microphone } = platform.openware;
	expect(await microphone.list()).toEqual({ names: ["Test microphone"], rate: 48_000 });
	const hear = vi.fn();
	platform.hears(sound(0));
	const stop = await microphone.record({ name: "Test microphone", hear });
	expect(platform.recordsFrom).toBe("Test microphone");
	platform.hears(sound(1));
	expect(hear.mock.calls).toEqual([[sound(1)]]);
	await stop();
	platform.hears(sound(2));
	await stop();
	expect(hear).toHaveBeenCalledTimes(1);
	expect(platform.recordsFrom).toBeNull();
	expect(platform.calls.filter(({ method }) => method === "audio.record.stop")).toHaveLength(1);
});

it("tells why it does not record, and when it stops by itself", async () => {
	const platform = createFakePlatform({ microphone: "refused" });
	const { microphone } = platform.openware;
	const [hear, ended] = [vi.fn(), vi.fn()];
	await expect(microphone.record({ hear, ended })).rejects.toMatchObject({ code: "CANCELLED" });
	platform.setMicrophone("missing");
	await expect(microphone.record({ hear, ended })).rejects.toMatchObject({ code: "NOT_FOUND" });
	platform.setMicrophone("allowed");
	await microphone.record({ hear, ended });
	platform.unplugMicrophone();
	expect(ended).toHaveBeenCalledTimes(1);
	platform.hears(sound(1));
	expect(hear).not.toHaveBeenCalled();
});

it("tells of microphones that come and go", () => {
	const platform = createFakePlatform();
	const heard = vi.fn();
	const stop = platform.openware.microphone.onChange(heard);
	platform.unplugMicrophone();
	expect(heard).toHaveBeenCalledWith({ names: [], rate: 48_000 });
	stop();
	platform.setMicrophone("allowed");
	expect(heard).toHaveBeenCalledTimes(1);
});
