# Audacity 3.7.2 (Windows x64) — Feature Map

Generated 2026-11-08 by the feature-mapping workflow; evidence tags updated 2026-11-10 from runtime captures with the
Extra menu on (372 menu commands), right-click menus, 111 dialogs, the mouse probe and measured behaviour tests.
Raw data (in `../evidence/`): `menus.json`, `prefs.json`, `static.json`, merged in `inventory.csv`; `mouse/`,
`dialogs/`, `behaviour-tests.json`.

**Evidence tags**
- **[M]** observed in the live menu bar (Win32 HMENU read)
- **[P]** observed in the live Preferences dialog
- **[S]** static, from shipped files (plug-in manifests, modules, XML menu definitions)
- **[R]** observed in a right-click menu (`../evidence/mouse/context-menus.json`, listed in MOUSE.md)
- **[D]** observed as a dialog at runtime (`../evidence/dialogs/`, fields in PARAMETERS.md)
- **[H]** observed by the mouse probe: cursor, hover hint or tooltip (MOUSE.md)
- **[T]** performed and measured by a behaviour test (BEHAVIOUR-TESTS.md)
- **[C]** string-catalog only: the label ships in the UI catalog but was not observed anywhere at runtime. Inferred, not runtime-verified.

**Coverage:** 372 menu commands (12 menus including Extra; 257 without it), 18 settings pages (170 settings), 27 Nyquist plug-ins, 16 feature modules, and 406 catalog gap candidates triaged (292 remain unmatched once the Extra menu is captured). Excluded: Recent Files contents (user data), audio/MIDI device lists (machine-specific), effect parameter labels, progress/status messages and developer-only commands.

---

## 1. Projects and files
| Feature | Entry point | Ev |
|---|---|---|
| New / open / close project | File > New `Ctrl+N`, Open `Ctrl+O`, Close Project `Ctrl+W` | M |
| Save project (.aup3), save as, backup copy | File > Save Project > Save `Ctrl+S` / Save As / Backup Project | M |
| Recent files list (with clear) | File > Recent Files | M |
| Recover projects after a crash | Automatic Crash Recovery dialog at startup (Recover/Discard Selected, Skip) | D |
| Import audio, MIDI, labels, raw (headerless) data | File > Import > Audio `Ctrl+Shift+I` / MIDI / Labels / Raw Data | M |
| Import legacy .aup projects and LOF file lists | `mod-aup`, `mod-lof` | S |
| Import filter rules (choose importer per file type) | Preferences > Extended Import | P |
| Music-loop import: auto-match tempo / switch to beats view | Preferences > Import / Export | P |
| Export audio (whole project, selection, or multiple files) | File > Export Audio `Ctrl+Shift+E`: Export Range = Entire Project / Current Selection / Multiple Files; also on the empty-area right-click menu | M, D, R, T |
| Quick export as MP3 / WAV / OGG / FLAC | Extra > Export > Export as MP3 / WAV / OGG / FLAC | M |
| Export labels (standard or extended with frequency ranges) | File > Export Other > Export Labels; Preferences > Import / Export | M, P |
| Export MIDI / Allegro (time in seconds or beats) | File > Export Other > Export MIDI | M, P |
| Audio formats: WAV/AIFF and other PCM, MP3 (LAME encode, mpg123 decode), Ogg Vorbis, Opus, FLAC, WavPack, MP2, FFmpeg (optional download), external command-line encoder | `mod-pcm/mp3/mpg123/ogg/opus/flac/wavpack/mp2/ffmpeg/cl`; Preferences > Libraries | S, P |
| Metadata (tag) editor | Edit > Metadata Editor | M |
| Default folders (open, save, import, export, macro output, temp) | Preferences > Directories | P |
| Quit | File > Quit Audacity `Ctrl+Q` | M |

## 2. Cloud and sharing (audio.com / MuseHub)
| Feature | Entry point | Ev |
|---|---|---|
| Save project to the cloud / open from the cloud | File > Save To Cloud, Open From Cloud | M |
| Update cloud audio preview | File > Update Cloud Audio Preview | M |
| Share audio (upload, get link) | File > Share Audio; Share Audio toolbar | M |
| Link or sign out of audio.com account | Help > Link audio.com account; Preferences > Cloud | M, P |
| Save/export behavior (always ask / cloud / computer) | Preferences > Cloud | P |
| Get more effects / AI effects (MuseHub) | Effect > Get more effects, Get AI effects | M |

## 3. Editing
| Feature | Entry point | Ev |
|---|---|---|
| Undo / redo | Edit > Undo `Ctrl+Z`, Redo `Ctrl+Y` | M |
| Undo history window (jump to state, discard levels, see disk use) | View > History | M, D |
| Cut, copy, paste, delete, duplicate (inside a clip the rest closes up but a clip boundary stays at the cut; paste merges into the clip; with nothing selected Cut does nothing, silently) | Edit menu (`Ctrl+X/C/V/K/D`) | M, T |
| Split cut / split delete (leave gap), silence, trim | Edit > Remove Special | M, T |
| Clips: split, split new, join, detach at silences, rename | Edit > Audio Clips | M |
| Per-clip pitch and speed (non-destructive), pitch up/down, render | Edit > Audio Clips > Pitch and Speed `Ctrl+Shift+P`, Pitch Up/Down, Render; clip ⋯ / right-click menu | M, R |
| Clip menu: cut, copy, paste, split, join, mute track, rename clip | Clip title bar ⋯ button or right-click on a clip; Split/Join also in Edit > Audio Clips | R, T |
| Vertical scale: linear (amp) / logarithmic (dB) / linear (dB), half wave, zoom in/out/reset | Right-click or drag on the track's vertical scale (Ctrl+wheel zooms) | R, H |
| Add mono / stereo / label track, export, select all from the empty track area | Right-click below the last track | R |
| Labels: add at selection or playhead, paste text to new label, type-to-create | Edit > Labels | M, P |
| Label editor (table) | Edit > Labels > Label Editor | M |
| Edit by label regions (cut, delete, split, join, copy, silence, detach) | Edit > Labeled Audio | M |
| Volume envelope tool, draw tool (redraw samples), multi-tool | Tools toolbar (`F2`, `F3`, `F6`); per-spot behaviour in MOUSE.md | M, H |
| Time-shift clips (a clip dropped onto another snaps next to it; clips never overlap) | Drag a clip's title bar (Shift: all clips on the track); Extra > Edit > Time Shift Left / Right | M, H, T |
| Trim or stretch a clip by its edge | Drag the top part of a clip's left/right edge (Alt: stretch) | H |
| Editing behaviors: cut lines, clips push others, paste as new clip, select-all-if-none | Preferences > Tracks Behaviors | P |
| Sync-lock (keep tracks synchronized during edits; off by default, so labels stay put when only audio is cut) | Tracks > Keep tracks synchronized | M, T |

## 4. Selection and navigation
| Feature | Entry point | Ev |
|---|---|---|
| Select all / none / in all tracks / sync-locked tracks | Select menu | M |
| Region selection (playhead-based, track start/end, store/retrieve) | Select > Region | M |
| Spectral (frequency) selection, peak-frequency snapping | Select > Spectral; Spectral Selection toolbar; Preferences > Spectrograms | M, P |
| Select by clip / clip boundaries (also: double-click a clip) | Select > Audio Clips | M, T |
| Store / return to cursor position; snap to zero crossings | Select menu | M |
| Snapping to grid or time units (nearest / prior / off) | Snapping toolbar; Extra > Selection > Snap-To Off / Nearest / Prior | M |
| Numeric selection entry (start/end/length/center) | Selection toolbar | M |
| Cursor movement (selection, track, clip, project boundaries) | Transport > Cursor to | M |
| Keyboard focus navigation between tracks and toolbars | Extra > Focus (previous/next/first/last track, toolbars to tracks) | M |

## 5. Playback
| Feature | Entry point | Ev |
|---|---|---|
| Play/stop, play and set cursor, play once, pause | Transport > Playing (`Space`, `X`, `Shift+Space`, `P`) | M |
| Looping (enable, set to selection, set in/out, clear) | Transport > Looping; drag in the timeline ruler to define a loop region; ruler right-click | M, R, H |
| Scrub, seek, scrub ruler | Transport > Scrubbing | M |
| Variable-speed playback | Play-at-Speed toolbar | M |
| Cut preview; play before/after selection edges; play one second | Preferences > Playback; Extra > Transport (Play Cut Preview, Play Before/After Selection Start/End, Play One Second, Play to Selection) | P, M |
| Continuous scrolling (pinned playhead) | Transport > Transport Options; timeline right-click menu | M, R |
| Effect preview length, seek step sizes, micro-fades | Preferences > Playback | P |
| Playback and recording meters (configurable dB range) | Meter toolbars; Preferences > Interface | M, P |

## 6. Recording
| Feature | Entry point | Ev |
|---|---|---|
| Record, record onto a new track, append record | Transport > Recording (`R`, `Shift+R`) | M |
| Timer record (scheduled recording) | Transport > Recording > Timer Record `Shift+T` | M |
| Punch-and-roll recording (with pre-roll/crossfade) | Transport > Recording `Shift+D`; Preferences > Recording | M, P |
| Sound-activated recording with threshold | Transport > Transport Options; Preferences > Recording | M, P |
| Overdub (hear other tracks), input monitoring | Transport > Transport Options; Preferences > Recording | M, P |
| Dropout detection | Preferences > Recording | P |
| Automatic naming of recorded tracks (custom name, number, date, time) | Preferences > Recording | P |
| Device, host API, channels, sample rate and format, latency compensation | Audio Setup toolbar; Preferences > Audio Settings | M, P |
| Rescan audio devices | Transport > Rescan Audio Devices | M |

## 7. Tracks and mixing
| Feature | Entry point | Ev |
|---|---|---|
| Add mono, stereo, label or time track | Tracks > Add New | M |
| MIDI/note tracks (import, playback through MIDI devices) | `lib-note-track`; Preferences > MIDI Devices | S, P |
| Mix stereo to mono; mix and render (in place / new track) | Tracks > Mix | M |
| Resample tracks | Tracks > Resample | M |
| Remove tracks; mute/unmute all or selected | Tracks > Remove Tracks, Mute/Unmute | M |
| Pan left/right/center; per-track gain/pan/solo | Tracks > Pan; track control panel sliders and Mute/Solo (hover hints in MOUSE.md) | M, H, T |
| Align tracks (end to end, together, to zero/cursor/selection) | Tracks > Align Tracks | M |
| Sort tracks by start time or name | Tracks > Sort Tracks | M |
| Track menu: rename, move up/down/top/bottom, make stereo, split stereo, split to mono, swap channels, wave color (Instrument 1-4), change rate (8 kHz-384 kHz, Other) / format (16-bit, 24-bit, 32-bit float) | Track control panel ⋯ menu or right-click | R |
| Track view modes: waveform, spectrogram, multi-view | Track menu; Preferences > Tracks | P, R |
| Mixer window | View > Mixer | M |

## 8. Views and interface
| Feature | Entry point | Ev |
|---|---|---|
| Zoom in/out/normal/to selection; zoom toggle with two presets | View > Zoom; Preferences > Tracks | M, P |
| Mouse wheel: scroll tracks vertically (plain or Alt), scroll the timeline (Shift), zoom the timeline (Ctrl); over a vertical scale Ctrl/Shift change that scale | Track area, track panel, vertical scales (MOUSE.md, Mouse wheel) | H |
| Fit to width/height; collapse/expand tracks | View > Track Size | M |
| Skip view to selection start/end | View > Skip to | M |
| Timeline as minutes:seconds or beats and measures; tempo and time signature | View > Timeline; Time Signature toolbar | M |
| Show clipping and RMS in waveform | View menu | M |
| Waveform display options (linear/dB scale, half-wave, sample display) | Preferences > Tracks | P |
| Spectrogram display (scales incl. Mel/Bark/ERB, color schemes, reassignment and pitch algorithms, window size/type, zero padding) | Preferences > Spectrograms; track menu; vertical-scale right-click (Linear / Logarithmic / Mel / Bark / ERB / Period, zoom) | P, R |
| 15 dockable toolbars, reset layout | View > Toolbars | M |
| Themes (Classic, Light, Dark, High Contrast, Custom) | Preferences > Interface | P |
| About 50 interface languages, RTL layout option | Preferences > Interface | P |
| Optional Extra menus (power-user/keyboard commands) | View > Extra Menus; Preferences > Interface | M, P |
| Full-screen mode | Extra > Enable Full Screen | M |
| Keyboard shortcut editor (set, clear, import/export, defaults) | Preferences > Shortcuts | P |
| Beep on completion; "How to get help" at launch | Preferences > Interface | P |

## 9. Effects (built-in)
Realtime effect stacks `E`, Repeat Last Effect `Ctrl+R`, Plugin Manager, effect presets (save/manage) **[M, C]**. Menu grouping and sort order are set in Preferences > Effects **[P]**.

| Group | Effects | Ev |
|---|---|---|
| Volume and compression | Amplify, Auto Duck, Compressor, Limiter, Loudness Normalization, Normalize | M |
| Fading | Adjustable Fade, Crossfade Clips, Crossfade Tracks, Fade In, Fade Out, Studio Fade Out | M |
| Pitch and tempo | Change Pitch, Change Speed and Pitch, Change Tempo, Paulstretch, Sliding Stretch | M |
| EQ and filters | Bass and Treble, Filter Curve EQ, Graphic EQ, High-Pass, Low-Pass, Notch, Shelf | M |
| Noise removal and repair | Click Removal, Clip Fix, Noise Gate, Noise Reduction (with noise profile), Repair | M |
| Delay and reverb | Delay, Echo, Reverb | M |
| Distortion and modulation | Distortion, Phaser, Tremolo, Vocoder, Wahwah | M |
| Special | Invert, Repeat, Reverse, Truncate Silence | M |
| Spectral tools | Spectral Delete, Spectral Edit Multi Tool, Parametric EQ, Shelves | M |
| Legacy | Classic Filters, Legacy Compressor, Legacy Limiter | M |

## 10. Generators and analyzers
| Kind | Items | Ev |
|---|---|---|
| Generate | Chirp, DTMF Tones, Noise, Pluck, Rhythm Track, Risset Drum, Silence, Tone | M |
| Analyze | Contrast (WCAG-style loudness contrast), Plot Spectrum (export, replot), Beat Finder, Find Clipping, Label Sounds, Measure RMS | M |

## 11. Automation, scripting and tools
| Feature | Entry point | Ev |
|---|---|---|
| Macros: create/edit (Macro Manager), apply from palette, batch-apply to files | Tools > Macro Manager, Apply Macro | M, D |
| Nyquist Prompt (run Nyquist/Lisp code on audio) | Tools > Nyquist Prompt | M |
| Install Nyquist plug-ins | Tools > Nyquist Plugin Installer | M |
| Regular interval labels | Tools > Regular Interval Labels | M |
| Sample data export/import (text) | Tools > Sample Data Export / Import | M |
| External scripting via named pipe (mod-script-pipe; "Scriptables" commands) | Preferences > Modules; Extra > Scriptables I / II (Select Time, Set Track, Compare Audio, ...) | S, P, M, D |
| Benchmark; reset configuration | Tools > Run Benchmark, Reset Configuration | M |

## 12. Plug-in hosting
| Feature | Entry point | Ev |
|---|---|---|
| Host LADSPA, LV2, VST, VST3 and Nyquist plug-ins | `lib-ladspa/lv2/vst/vst3`, `lib-nyquist-effects`; Preferences > Effects (search locations) | S, P |
| Plugin Manager (enable, disable, rescan); optionally skip the startup scan | Generate/Effect/Analyze/Tools > Plugin Manager; Preferences > Effects | M, P |
| Optional modules: enable/disable per module | Preferences > Modules | P |

## 13. Help, diagnostics and updates
| Feature | Entry point | Ev |
|---|---|---|
| Quick help, manual, support site | Help menu | M |
| Audio/MIDI device info, log viewer, support data bundle | Help > Diagnostics | M |
| Update check and update notifications | Help > Check for Updates; Preferences > Application | M, P |
| Crash reporting (send / don't send) | Crash dialog (`crashreporter.exe`, `lib-sentry-reporting`); seen once at runtime | S, D |
| Usage info (UUID) | Preferences > Application | P |
| About | Help > About Audacity | M |

---

### Catalog-only items left unconfirmed
These labels ship in the catalog, but no runtime capture (menus with the Extra menu on, right-click menus, 111 dialogs) showed them. They may be compiled out of release builds or exist only in developer builds:
*Automated Recording Level Adjustment*, *Nyquist Workbench*, *1st Experimental Command*, *Quantize Notes / Find Notes*.
(*Compare Audio*, listed here before, is in Extra > Scriptables II and opens a dialog.)
