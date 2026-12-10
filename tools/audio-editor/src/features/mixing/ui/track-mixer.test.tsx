import { render, screen } from "@solidjs/testing-library";
import { expect, test } from "vitest";
import { addTrack, project, setProject, type Track } from "../../../model/project.ts";
import { muteCommand } from "../state.ts";
import { TrackMixer } from "./track-mixer.tsx";

test("Mute, Solo and the extra command are icon buttons named by their action, and the toggles read as pressed", () => {
	setProject("tracks", []);
	addTrack("drums", 8000, [new Float32Array(8000)]);
	const [drums] = project.tracks as [Track];
	render(() => <TrackMixer track={drums} extra={{ ...muteCommand, name: "Effects" }} />);
	const button = (name: string) => screen.getByRole("button", { name });
	for (const name of ["Mute", "Solo", "Effects"]) {
		expect(button(name).querySelector("svg"), name).not.toBeNull();
		expect(button(name).textContent, name).toBe("");
		expect(button(name).closest(".icon-button--small"), name).not.toBeNull();
	}
	expect(button("Mute").getAttribute("aria-pressed")).toBe("false");
	expect(button("Effects").hasAttribute("aria-pressed")).toBe(false);
	setProject("tracks", 0, "mute", true);
	expect(button("Mute").getAttribute("aria-pressed")).toBe("true");
	expect(button("Solo").getAttribute("aria-pressed")).toBe("false");
	expect(screen.getByRole("slider", { name: "Gain" }).title).toBe("Gain: +0.0 dB");
});
