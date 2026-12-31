import { createFakePlatform } from "@openware/tool-sdk/testing";
import { fireEvent, render, screen, waitFor } from "@solidjs/testing-library";
import { expect, it } from "vitest";
import { VoicePanel } from "./voice-panel.tsx";

const press = (name: string) => fireEvent.click(screen.getByRole("button", { name }));
const status = () => screen.getByRole("status").textContent;

it("records until it is stopped, and says how long and how loud", async () => {
	const platform = createFakePlatform();
	render(() => <VoicePanel openware={platform.openware} />);
	await screen.findByRole("option", { name: "Test microphone" });
	press("Record");
	await waitFor(() => expect(status()).toContain("Recording"));
	platform.hears({ samples: Float32Array.of(0.25, -0.5), at: 1.5 });
	expect(status()).toBe("Recording 1.5 s, peak 0.50");
	press("Stop");
	await waitFor(() => expect(status()).toBe("Recorded 1.5 s, peak 0.50"));
	expect(platform.recordsFrom).toBeNull();
});

it("says why it does not record, and that the microphone stopped", async () => {
	const platform = createFakePlatform({ microphone: "refused" });
	render(() => <VoicePanel openware={platform.openware} />);
	press("Record");
	expect((await screen.findByRole("alert")).textContent).toBe("The microphone was not allowed");
	platform.setMicrophone("allowed");
	press("Record");
	await waitFor(() => expect(status()).toContain("Recording"));
	platform.unplugMicrophone();
	expect(screen.getByRole("alert").textContent).toBe("The microphone stopped.");
});
