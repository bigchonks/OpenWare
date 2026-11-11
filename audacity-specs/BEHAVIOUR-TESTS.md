# Behaviour tests (L3)

Each test starts from a cleared project, imports a known input file (fixture), performs the action, exports the whole project and measures the exported file. Right after the action (before export) the project state is read from the app (audacity_state.py): tracks, clip boundaries, labels and selected tracks, which the exported audio cannot show. A message the action shows is recorded as the result.
**pass** / **fail**: checked against expected ranges written before the run. **observed**: no expectation was set; the measurements answer a question the label leaves open, and *Finding* says what they show.
Output files: WAV (pcm16, 44100 Hz), the export defaults. Measurement method: see the end of this file.

| Test | Given | When | Then | Result | Finding | Time |
|---|---|---|---|---|---|---|
| mix-stereo-to-mono | stereo, left = 440 Hz sine peak -6.02 dBFS, right = silence | Tracks > Mix > Mix Stereo Down to Mono | observe channels and level | **observed** (channels=1, peak_dbfs=-12.03, rms_dbfs=-15.05, duration_s=1.0) | Channels are averaged, not summed: left at -6.02 dBFS plus a silent right gives -12.03 dBFS (half the amplitude). | 8.6 s |
| export-two-tracks | one mono track, 440 Hz sine peak -6.02 dBFS | Edit > Duplicate, then export | observe level of the exported mix | **observed** (channels=1, peak_dbfs=0.0, rms_dbfs=-3.01) | Tracks are summed on export with no limiting: two -6.02 dBFS copies reach 0 dBFS and 320 samples are hard-clipped. | 8.6 s |
| delete-first-clip | mono track with two clips: tone 0-0.5 s and tone 2.5-3.0 s, first clip selected | Edit > Delete | observe length and whether the start is silent | **observed** (duration_s=3.0, head_rms_dbfs=silent, tail_rms_dbfs=-9.03, clip_count=1, clips=gap_sine_2s_silence: 2.5-3.0) | The later clip keeps its position (state: still at 2.5-3.0 s); the deleted clip's time becomes silence and the length stays 3.0 s (default: "Editing a clip can move other clips" off). | 10.1 s |
| delete-leave-gap-first-clip | same two clips, first clip selected | Edit > Remove Special > Delete and leave gap | observe length and whether the start is silent | **observed** (duration_s=3.0, head_rms_dbfs=silent, tail_rms_dbfs=-9.03, clip_count=1, clips=gap_sine_2s_silence: 2.5-3.0) | Same result as Delete here: one clip left at 2.5-3.0 s, silent start, length 3.0 s. | 10.2 s |
| trim-to-first-clip | same two clips, first clip selected | Edit > Remove Special > Trim Audio | observe length (0.5 s if only the first clip is kept) | **observed** (duration_s=0.5, head_rms_dbfs=-9.03, tail_rms_dbfs=-9.03, clip_count=1, clips=gap_sine_2s_silence: 0.0-0.5) | Only the selected clip remains: one clip at 0.0-0.5 s, length 0.5 s. | 10 s |
| delete-middle-of-clip | 1.0 s sine, one clip, 0.25-0.75 s selected | Edit > Delete | 0.5 s remains | **pass** (duration_s=0.5) | The rest closes up, but a clip boundary remains where the cut was: two clips, 0-0.25 s and 0.25-0.5 s. | 9.4 s |
| cut-middle-of-clip | 1.0 s sine, one clip, 0.25-0.75 s selected | Edit > Cut | 0.5 s remains | **pass** (duration_s=0.5) | Same as Delete on the track: two clips, 0-0.25 s and 0.25-0.5 s. | 9.7 s |
| delete-leave-gap-middle | 1.0 s sine, one clip, 0.25-0.75 s selected | Edit > Remove Special > Delete and leave gap | length stays 1.0 s, two clips | **pass** (duration_s=1.0, clip_count=2) | The gap stays and splits the clip: 0-0.25 s and 0.75-1.0 s. | 9.7 s |
| paste-into-middle | 1.0 s sine copied to the clipboard, cursor at 0.5 s | Edit > Paste | 2.0 s | **pass** (duration_s=2.0) | The pasted audio merges into the clip: one clip 0-2.0 s, no boundaries. | 9.9 s |
| split-at-cursor | 1.0 s sine, one clip, cursor at 0.5 s | Edit > Audio Clips > Split | two clips, same audio | **pass** (duration_s=1.0, corr_with_ref=1.0, clip_count=2) | Two clips, 0-0.5 s and 0.5-1.0 s; the audio is unchanged. | 9.5 s |
| split-then-join | 1.0 s sine split at 0.5 s | Select All, Edit > Audio Clips > Join | one clip again, same audio | **pass** (duration_s=1.0, corr_with_ref=1.0, clip_count=1) | Join restores a single clip 0-1.0 s; the audio is unchanged. | 10.3 s |
| drag-clip-onto-clip | two clips: tone 0-0.5 s and 2.5-3.0 s, fitted to the window width | drag the second clip's title bar left by 2.25 s (onto the first clip) | observe clip positions and the exported length | **observed** (duration_s=1.0, peak_dbfs=-6.02, clip_count=2, clips=gap_sine_2s_silence: 0.0-0.5, 0.5-1.0) | Clips do not overlap: dropped onto the first clip, the second snaps to just after it (0.5-1.0 s, not 0.25 s); the export is 1.0 s. | 10.4 s |
| cut-nothing-selected | 1.0 s sine, nothing selected | Edit > Cut | observe any message and the audio | **observed** (duration_s=1.0, clip_count=1, clips=sine440_-6dB_1s: 0.0-1.0) | Nothing happens and no message appears: audio and clips are unchanged. | 11.5 s |
| effect-nothing-selected | 1.0 s sine, nothing selected | Effect > Amplify | observe the message or window and the audio | **observed** (message: 'No Audio Selected': Select the audio for Amplify to use (for example, Ctrl + A to Select All) then try again. (closed: OK (message box)); duration_s=1.0, peak_dbfs=-6.02) | A message and no change: "Select the audio for Amplify to use (for example, Ctrl + A to Select All) then try again." | 9 s |
| label-after-cut-all-tracks | 1.0 s sine and a label L1 at 0.8 s, all tracks selected, 0.2-0.4 s | Edit > Cut | observe the label position | **observed** (duration_s=0.8, labels=L1 @ 0.6-0.6, selected_tracks=sine440_-6dB_1s; Labels 1) | The label moves with the audio: L1 goes from 0.8 s to 0.6 s. The cut also leaves a clip boundary at 0.2 s. | 12.4 s |
| label-after-cut-audio-only | 1.0 s sine and a label L1 at 0.8 s, only the audio track selected, 0.2-0.4 s | Edit > Cut | observe the label position | **observed** (duration_s=0.8, labels=L1 @ 0.8-0.8, selected_tracks=sine440_-6dB_1s) | The label stays at 0.8 s while the audio after the cut moves 0.2 s left, so label and audio drift apart (sync-lock is off by default). | 12.9 s |
| copy-paste-at-end | 1.0 s 440 Hz sine, all selected | Edit > Copy, cursor to project end, Edit > Paste | 2.0 s of the same tone | **pass** (duration_s=2.0, freq_hz=439.8, peak_dbfs=-6.02) |  | 9.3 s |
| undo-amplify | 440 Hz sine peak -6.02 dBFS | Effect > Amplify 6 dB, then Edit > Undo | identical to the input | **pass** (peak_dbfs=-6.02, corr_with_ref=1.0, duration_s=1.0) |  | 9.7 s |
| drag-select-delete | 1.0 s sine, fitted to the window width | drag from 0.25 s to 0.75 s in the waveform, then Edit > Delete | about 0.5 s remains | **pass** (duration_s=0.5003) |  | 10.2 s |
| shift-click-extends | 1.0 s sine, fitted to the window width | click at 0.25 s, Shift+click at 0.75 s, then Edit > Delete | about 0.5 s remains | **pass** (duration_s=0.5003) |  | 9.9 s |
| double-click-clip-delete | two clips: tone 0-0.5 s and 2.5-3.0 s, fitted to the window width | double-click inside the first clip, then Edit > Delete | observe length (compare with delete-first-clip, which selects the first clip by menu) | **observed** (duration_s=3.0, head_rms_dbfs=silent, tail_rms_dbfs=-9.03, clip_count=1, clips=gap_sine_2s_silence: 2.5-3.0) | A double-click selects exactly the clip under the pointer: after Delete only the second clip remains (2.5-3.0 s). | 10.4 s |
| change-speed-2x | 1.0 s 440 Hz sine | Effect > Change Speed and Pitch, Speed Multiplier 2 | half as long and an octave higher | **pass** (duration_s=0.5, freq_hz=879.0) |  | 9.2 s |
| change-tempo-plus100 | 1.0 s 440 Hz sine | Effect > Change Tempo, Percent Change 100 | half as long, pitch unchanged | **pass** (duration_s=0.4997, freq_hz=440.3) |  | 9.2 s |
| change-pitch-plus12 | 1.0 s 440 Hz sine | Effect > Change Pitch, Semitones 12 | same length, an octave higher (measured mid-clip; the default algorithm leaves a quiet, noisy tail) | **pass** (duration_s=1.0, mid_freq_hz=880.0) |  | 9.1 s |
| truncate-silence-default | 0.5 s tone, 2.0 s digital silence, 0.5 s tone (3.0 s) | Effect > Truncate Silence with default settings | observe the new length | **observed** (duration_s=1.4998, peak_dbfs=-6.02) | With default settings the 2.0 s silence is shortened to 0.5 s (3.0 s becomes 1.5 s); the tones are untouched. | 9 s |
| limiter-threshold-10 | 440 Hz sine peak -6.02 dBFS | Effect > Limiter, Threshold -10 dB, other settings default | observe output peak and RMS | **observed** (peak_dbfs=-0.99, rms_dbfs=-3.94, duration_s=1.0) | The output peak ends at -0.99 dBFS, above the -10 dB threshold: the default make-up gain raises the limited signal back to about -1 dBFS. | 9.1 s |
| compressor-20-ratio4 | 440 Hz sine peak -6.02 dBFS | Effect > Compressor, Threshold -20 dB, Ratio 4 | observe output peak and RMS | **observed** (peak_dbfs=-6.18, rms_dbfs=-17.19) | Peak barely changes (-6.18 dBFS) while RMS drops to -17.2 dBFS; measured with factory defaults for the other settings (a profile with saved settings gave -6.91 / -18.76). | 9.4 s |
| high-pass-4000 | 440 Hz sine, RMS -9.03 dBFS | Effect > High-Pass Filter, Frequency 4000 Hz, default roll-off | observe attenuation of a tone ~3.2 octaves below the cutoff | **observed** (rms_dbfs=-30.55, tail_rms_dbfs=-30.55, freq_hz=440.0) | A tone 3.2 octaves below the cutoff loses 21.5 dB: about 6.8 dB per octave, a gentle default roll-off. | 10.3 s |
| low-pass-110 | 440 Hz sine, RMS -9.03 dBFS | Effect > Low-Pass Filter, Frequency 110 Hz, default roll-off | observe attenuation of a tone 2 octaves above the cutoff | **observed** (rms_dbfs=-21.33, tail_rms_dbfs=-21.33, freq_hz=439.5) | A tone 2 octaves above the cutoff loses 12.3 dB: about 6 dB per octave. | 9.2 s |
| echo-default-length | 1.0 s 440 Hz sine | Effect > Echo, Delay time 0.25 s, Decay factor 0.5 | observe length and level | **observed** (duration_s=1.0, peak_dbfs=-0.56, rms_dbfs=-5.13, tail_rms_dbfs=-3.57) | The length stays 1.0 s: the echo is confined to the selection, no tail is added; the level rises once the echoes overlap (end RMS -3.57 vs -9.03 at the start). | 9 s |
| paulstretch-10 | 1.0 s 440 Hz sine | Effect > Paulstretch, Stretch Factor 10 | observe length and pitch | **observed** (duration_s=9.9381, freq_hz=440.2, peak_dbfs=-1.88) | About 10 times longer (9.94 s) at the same pitch (440 Hz). | 9.3 s |
| pan-left | mono 440 Hz sine peak -6.02 dBFS | Tracks > Pan > Left, then export | observe channels and per-channel levels | **observed** (channels=2, peak_dbfs_ch0=-6.02, peak_dbfs_ch1=silent) | Panning a mono track exports a stereo file: left keeps -6.02 dBFS, right is digital silence. | 8.4 s |
| repeat-2 | 1.0 s 440 Hz sine | Effect > Repeat, Number of repeats to add 2 | 3.0 s long (original plus two copies) | **pass** (duration_s=3.0, freq_hz=439.8) |  | 9.3 s |
| tone-over-selection | 1.0 s audio, all selected | Generate > Tone, Frequency 1000 Hz, Amplitude 0.5 | 1.0 s of 1000 Hz at -6 dBFS | **pass** (duration_s=1.0, freq_hz=999.5, peak_dbfs=-6.02) |  | 9.2 s |
| chirp-defaults | 1.0 s audio, all selected | Generate > Chirp with default settings | observe start/end frequency and level | **observed** (duration_s=1.0, head_freq_hz=480.0, tail_freq_hz=1275.0, head_rms_dbfs=-5.33, tail_rms_dbfs=-20.31) | A rising sweep: mean 480 Hz over the first 10 % and 1275 Hz over the last 10 %, consistent with 440 to 1320 Hz; the amplitude also falls (-5.3 to -20.3 dB RMS). | 9.1 s |
| noise-white-05 | 1.0 s audio, all selected | Generate > Noise, white, Amplitude 0.5 | observe peak and RMS | **observed** (peak_dbfs=-6.02, rms_dbfs=-10.78, duration_s=1.0) | Amplitude sets the peak (-6.02 dBFS for 0.5); RMS is 4.8 dB lower, as for uniformly distributed white noise. | 9.2 s |
| normalize-1dB | 440 Hz sine peak -6.02 dBFS | Effect > Normalize, peak amplitude -1.0 dB | peak -1.0 dBFS | **pass** (peak_dbfs=-1.0, duration_s=1.0) |  | 9.3 s |
| fade-in | constant 440 Hz sine | Effect > Fading > Fade In | linear: first 10% at about -33.8 dB, last 10% at about -9.5 dB | **pass** (head_rms_dbfs=-33.8, tail_rms_dbfs=-9.47) |  | 8.6 s |
| amplify-6dB | 440 Hz sine peak -6.02 dBFS | Effect > Amplify, 6.0 dB | peak about 0 dBFS | **pass** (peak_dbfs=-0.02) |  | 9.3 s |
| silence-audio | 440 Hz sine | Edit > Remove Special > Silence Audio | digital silence, same length | **pass** (duration_s=1.0, silent=True) |  | 8.3 s |
| reverse | rising ramp | Effect > Special > Reverse | the fixture reversed sample for sample | **pass** (corr_with_reversed_ref=1.0) |  | 8.7 s |
| invert | 440 Hz sine | Effect > Special > Invert | every sample negated | **pass** (corr_with_ref=-1.0) |  | 8.5 s |

Total 402.3 s for 42 tests (average 9.6 s per test), budget 900 s.

## How the output was measured

```
  format        channels, rate (Hz), sample_format (pcm16 / pcm24 / float32), duration_s = frames / rate
  level         peak_dbfs = 20*log10(max |sample|) over all channels; rms_dbfs likewise with RMS.
                Digital silence is reported as null, with "silent": true (no -999 placeholders).
  clipping      clipped_samples = samples with |x| >= 0.9999 (full scale); a 0.0 dBFS peak with clipped
                samples > 0 means the signal was cut off, not just loud
  frequency     zero-crossing estimate on channel 0: crossings / 2 / seconds. Accurate for one dominant tone;
                meaningless for noise or chords. freq_hz = whole file, mid_freq_hz = middle 50 % (ignores
                edge effects such as fades and processing tails), head_/tail_freq_hz = first / last 10 %
                (an average over that window: on a sweep it is the mean frequency of the window, not the
                start/end frequency)
  windows       head_rms_dbfs / tail_rms_dbfs over the first / last 10 % of channel 0
  per channel   peak_dbfs_ch<N>, rms_dbfs_ch<N>
  vs fixture    corr_with_ref = normalised correlation of channel 0 with the fixture over the common length
                (1.0 = same waveform, -1.0 = inverted); corr_with_reversed_ref against the time-reversed fixture
```
