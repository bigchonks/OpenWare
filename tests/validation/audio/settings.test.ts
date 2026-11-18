import { test } from "vitest";
import { expectSettings } from "./support.ts";

// One test for each feature's settings criterion. The settings themselves, with their defaults,
// ranges, options and factory presets, are the ones the spec lists for the feature's commands.

test("audio.adjustable-fade.settings", () => expectSettings("audio.adjustable-fade"));
test("audio.auto-duck.settings", () => expectSettings("audio.auto-duck"));
test("audio.bass-treble.settings", () => expectSettings("audio.bass-treble"));
test("audio.change-pitch.settings", () => expectSettings("audio.change-pitch"));
test("audio.change-speed.settings", () => expectSettings("audio.change-speed"));
test("audio.change-tempo.settings", () => expectSettings("audio.change-tempo"));
test("audio.chirp.settings", () => expectSettings("audio.chirp"));
test("audio.classic-filters.settings", () => expectSettings("audio.classic-filters"));
test("audio.click-removal.settings", () => expectSettings("audio.click-removal"));
test("audio.clip-fix.settings", () => expectSettings("audio.clip-fix"));
test("audio.compressor.settings", () => expectSettings("audio.compressor"));
test("audio.crossfades.settings", () => expectSettings("audio.crossfades"));
test("audio.delay.settings", () => expectSettings("audio.delay"));
test("audio.distortion.settings", () => expectSettings("audio.distortion"));
test("audio.dtmf.settings", () => expectSettings("audio.dtmf"));
test("audio.echo.settings", () => expectSettings("audio.echo"));
test("audio.effects.settings", () => expectSettings("audio.effects"));
test("audio.legacy-dynamics.settings", () => expectSettings("audio.legacy-dynamics"));
test("audio.limiter.settings", () => expectSettings("audio.limiter"));
test("audio.loudness.settings", () => expectSettings("audio.loudness"));
test("audio.modulation.settings", () => expectSettings("audio.modulation"));
test("audio.noise.settings", () => expectSettings("audio.noise"));
test("audio.noise-gate.settings", () => expectSettings("audio.noise-gate"));
test("audio.noise-reduction.settings", () => expectSettings("audio.noise-reduction"));
test("audio.normalize.settings", () => expectSettings("audio.normalize"));
test("audio.notch.settings", () => expectSettings("audio.notch"));
test("audio.pass-filters.settings", () => expectSettings("audio.pass-filters"));
test("audio.paulstretch.settings", () => expectSettings("audio.paulstretch"));
test("audio.pluck.settings", () => expectSettings("audio.pluck"));
test("audio.repeat.settings", () => expectSettings("audio.repeat"));
test("audio.reverb.settings", () => expectSettings("audio.reverb"));
test("audio.rhythm-track.settings", () => expectSettings("audio.rhythm-track"));
test("audio.risset-drum.settings", () => expectSettings("audio.risset-drum"));
test("audio.shelf.settings", () => expectSettings("audio.shelf"));
test("audio.sliding-stretch.settings", () => expectSettings("audio.sliding-stretch"));
test("audio.tone.settings", () => expectSettings("audio.tone"));
test("audio.truncate-silence.settings", () => expectSettings("audio.truncate-silence"));
test("audio.vocoder.settings", () => expectSettings("audio.vocoder"));
