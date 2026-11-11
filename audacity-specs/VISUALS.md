# Audacity 3.7.2 (Windows) — Visual Overview

Main window captured 2026-11-10 with `scripts/capture-visuals.ps1` on the probe project (`scenarios/probe-project.json`):
a time track, a mono track with two clips and a partial selection, a stereo track in spectrogram view, a label track,
and the optional toolbars and Extra menu switched on. Dialog patterns come from the 111 dialogs opened by the dialog walk
(`../evidence/dialogs/`, screenshots in `img/`), plus Preferences, the Export chooser, the Compressor and the Mixer
captured with their layout.
Evidence lives in `../evidence/visuals/`: screenshots, `*-regions.png` with the layout boxed, `*.layout.json` geometry,
and `visuals-summary.json` control counts. Colors are approximate, read from the screenshots.

## Main window layout (top to bottom)
```
┌ Title bar ───────────────────────────────────────────────────────────────┐
│ Menu bar: File Edit Select View Transport Tracks Generate Effect Analyze Tools [Extra] Help │
├ Top tool dock (2 rows, ~63 px) ──────────────────────────────────────────┤
│ [Transport: 7 big icon buttons] [Tools 2×2] [Edit 2×5] [Cut/Copy/Paste 2×2]* [Audio Setup] [Share/Get Effects] [Rec/Play meters] │
│ [Device: host ▾, mic ▾, channels ▾, speaker ▾]* (third row when on)      │
├ Timeline ruler (seconds or beats) + gear menu ───────────────────────────┤
│ Track control panel │ vertical  │ clip title bar "name"   ⋯             │
│ (~150 px wide)      │ scale     │ waveform / spectrogram / label / time canvas │
│   ……… empty dark track area below tracks ………                            │
├ Bottom tool dock (~63 px, + ~40 px with Spectral Selection*) ────────────┤
│ [Tempo / Time Sig] [Snap ☐ 1/8 ▾] [00 h 00 m 00 s ▾] [Selection start/end] [Play-at-Speed] │
│ [Spectral Selection: mode ▾, centre Hz ▾, width octaves ▾]*              │
├ Status bar ("Stopped.") ─────────────────────────────────────────────────┤
```
- The track area dominates: about 64% of the window height. Toolbars take about 18% across two docks.
- \* off by default (View > Toolbars, View > Extra Menus).
- Every toolbar is dockable and has a dotted grip on its left edge (21 grips/spacers with all toolbars on), so the layout can be rearranged.

## Button types
| Type | Where | Count and size | Look |
|---|---|---|---|
| **Large icon-only** | Transport (pause, play, stop, skip start/end, record, loop) | 7 × 52×52 px | Flat light-gray square tiles; dark glyphs with color accents (green play, dark-red record). The active button shows a pressed outline. |
| **Small icon-only** | Edit toolbar (zoom ×5, trim, silence, undo, redo); Tools toolbar (selection, envelope, draw, multi) | 13 × 25×25 px | Thin line icons in a dense grid. Disabled ones (Redo) are grayed. The active tool is highlighted. |
| **Gear icon buttons** | Timeline options, selection format, play-at-speed | 3 × ~27 px | Settings cog / small play glyph |
| **Icon + text** | Audio Setup (speaker + caret, label below), Share Audio, Get Effects (icon left, label right) | 3, 77–109 px wide | Same flat tile style; the label sits beside or below the icon |
| **Text-only, custom-drawn** | Track panel: Mute, Solo, Effects; Mixer: Mute, Solo | 5 | Small rounded pale-blue/gray pills drawn inside the canvas, *not* separate controls (seen only in screenshots) |
| **Text-only, native** | Dialogs: OK, Cancel, Apply, Preview, Presets & settings, Export to computer… | 2–4 per dialog | Standard Windows push buttons; the default button has a blue outline |
| **Round help icon** | Preferences | 2 | Blue "?" circle |

Total in the main window: **22 icon-only buttons (26 with the Cut/Copy/Paste toolbar), 3 icon+text buttons, 0 native text buttons** in the chrome. The main window favors icons; dialogs favor text.

## Other controls
- **Meters:** two horizontal stereo (L/R) meters with a dB scale from −54 to 0, each with a mic or speaker icon and a circular level knob.
- **Readouts:** a large digital time display (white digits on near-black, "00 h 00 m 00 s" with a format dropdown) and two smaller selection fields in the same style.
- **Sliders, two styles:** custom thin sliders with hollow circle thumbs (track gain/pan, play speed, mixer) vs native Windows trackbars with blue thumbs in effect dialogs.
- **Fields:** spin boxes for tempo and time signature, a dropdown for the snap grid, a checkbox for Snap.
- **Canvases:** ruler, track panel, meters and time display are fully custom-drawn (7 canvases in the main window, 9 with the optional toolbars).

## Track types (each row of the track area)
| Track | Control panel (left) | Vertical scale | Canvas |
|---|---|---|---|
| Mono audio | name with ⌄ collapse and ⋯ menu, ✕ close; Mute / Solo / Effects pills; gain and pan sliders | amplitude −1.0 … 1.0 | clips as rounded blocks with a pale-blue title bar (clip name, ⋯ menu); blue-violet waveform; the gap between clips is the dark track background; a selection shows as a lighter band |
| Stereo audio, spectrogram view | as mono | frequency in Hz (100 … 19000, log) per channel | two stacked black panels with a bright yellow-red line at the tone's frequency; channels separated by a draggable line |
| Label | name, collapse, menu only | none | grey band; a label is a line with round end handles and a text box ("Verse") above it |
| Time | name, collapse, menu only | speed % (50 … 200) | a second time ruler and a blue speed line at 100 % |

## Dialog patterns
Across the **111 dialogs** the menus open (median 377 × 298 px, from 256 × 132 to 914 × 642):
- **Effects, generators and analyzers (63)** follow one template: "Presets & settings" top-left (48), labeled numeric
  fields often paired with a native slider (36 dialogs have sliders), Preview bottom-left (43), Cancel plus
  Apply or Generate bottom-right. 35 dialogs contain a custom-drawn area (curve, graph, meter, time control).
- **Buttons** are text-only native push buttons; the most common are Cancel (112), OK (61), Help (48), Apply (39).
- **Tabs/trees:** only Preferences has pages (18, tree on the left); every other dialog is a single page.
- **Mostly custom-drawn** (controls not readable, see the screenshot): e.g. Label Editor (grid), Mixer, Timer Record
  and Generate Silence (time controls).

| Dialog | Pattern |
|---|---|
| Preferences | Classic **tree navigation on the left** (18 pages, nested), form on the right in labeled group boxes (label → dropdown/field rows), OK/Cancel/? bottom-right. Pure native Windows controls. |
| Effect (Compressor) | **Two columns**: labeled numeric fields, each paired with a slider, in groups (left); an interactive response-curve graph with a red-to-purple gradient (right). "Presets & settings" top-left, Preview bottom-left, Cancel/Apply bottom-right. |
| Export chooser | **Modern card layout**: bold headline, two large illustrated cards (cloud vs laptop) with title, description and outlined button, plus a "Don't show again" checkbox. Visually the most modern and marketing-like screen, different from the rest. |
| Mixer | **Channel strip** per track: name, track icon art, pan slider, Mute/Solo pills, tall vertical gain slider beside a vertical dB meter. |

## Visual style
- **Theme:** Light (default; Dark, High Contrast, Classic and Custom are available). Chrome is light gray (~#F0F0F0). The track area sits on a **dark slate background (~#2F3443)**, a strong contrast between light chrome and dark workspace.
- **Accent colors:** pale blue for track panels and clip headers (~#C8D4F0), blue-violet waveform (~#6464D0), and selection blue in lists and trees.
- **Iconography:** flat, monochrome line icons. Color appears only on play (green) and record (red).
- **Typography:** the Windows system UI font (Segoe UI) at small sizes, with oversized digits for the time display.
- **Density:** high, like a professional tool. 25 px buttons, two rows of toolbars, little whitespace except in the Export chooser.
- **Toolkit mix:** the main window is custom-drawn (wxWidgets canvases). Dialogs use native Windows controls, so they look like standard Windows dialogs, not like the main window.
