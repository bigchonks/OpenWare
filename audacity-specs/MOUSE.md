# Mouse controls

Observed by hovering over chosen spots in the running app (cursor shape and the app's own status-bar hint), plain and with modifier keys held, plus right-click menus read from the app. A hint describes what a click or drag at that spot *would* do; the hover itself changes nothing. *With modifiers* lists only what changes when the key is held; the texts are the app's own, so two modifiers can show the same hint. Clicks and drags that were actually performed and measured: BEHAVIOUR-TESTS.md: drag-select-delete, shift-click-extends, double-click-clip-delete, drag-clip-onto-clip.


## Selection tool

| Region | Spot | Cursor | Hint (what click/drag does) | With modifiers |
|---|---|---|---|---|
| timeline | timeline ruler (over selection) | arrow | Click and drag to define a looping region. |  |
| timeline | timeline ruler (outside selection) | arrow | Click and drag to define a looping region. |  |
| timeline | scrub ruler strip | arrow | Click & move to Scrub. Click & drag to Seek. |  |
| timeline | timeline settings button | arrow | Timeline Options |  |
| time track | time track: control panel name | arrow | Ctrl+Click to select or deselect track. Drag up or down to change track order. |  |
| time track | time track: speed envelope line | custom ([image](../evidence/mouse/cursors/51515969.png)) | Click and drag to warp playback time |  |
| time track | time track: body away from the line | custom ([image](../evidence/mouse/cursors/51515969.png)) | Click and drag to warp playback time |  |
| time track | time track: vertical scale | arrow | Right-click for menu. |  |
| track control panel | audio track control panel: close | arrow | Delete Track |  |
| track control panel | audio track control panel: name | arrow | Ctrl+Click to select or deselect track. Drag up or down to change track order. |  |
| track control panel | audio track control panel: collapse | arrow | Collapse |  |
| track control panel | audio track control panel: menu | arrow | Open menu... (Shift+M) |  |
| track control panel | audio track control panel: Mute | arrow | Mute (Shift+U) |  |
| track control panel | audio track control panel: Solo | arrow | Solo (Shift+S) |  |
| track control panel | audio track control panel: Effects | arrow | Effects |  |
| track control panel | audio track control panel: gain slider | arrow | Volume: +0.0 dB |  |
| track control panel | audio track control panel: pan slider | arrow | Pan: Center |  |
| track control panel | audio track control panel: empty area | arrow | Ctrl+Click to select or deselect track. Drag up or down to change track order. |  |
| audio track | waveform vertical scale | arrow | Right-click for menu. Ctrl+scroll to zoom. |  |
| audio track | clip title bar | custom ([image](../evidence/mouse/cursors/151654415.png)) | Drag clips to reposition them. Hold Shift and drag to move all clips on the same track. |  |
| audio track | clip menu button | arrow | Click to open clip context menu. |  |
| audio track | clip left edge (y 300–348) | custom ([image](../evidence/mouse/cursors/1309741527.png)) | Click and drag to move clip boundary in time | **alt**: Click and drag to stretch clip (cursor custom ([image](../evidence/mouse/cursors/45680081.png))) |
| audio track | clip left edge (y 354–432) | custom ([image](../evidence/mouse/cursors/124847621.png)) | Click and drag to select audio | **shift**: Click and drag to move left selection boundary. (cursor custom ([image](../evidence/mouse/cursors/33691989.png))); **ctrl**: Click and drag to move left selection boundary. (cursor custom ([image](../evidence/mouse/cursors/33691989.png))); **ctrl+shift**: Click and drag to move left selection boundary. (cursor custom ([image](../evidence/mouse/cursors/33691989.png))) |
| audio track | clip right edge (y 300–348) | custom ([image](../evidence/mouse/cursors/175508243.png)) | Click and drag to move clip boundary in time | **alt**: Click and drag to stretch clip (cursor custom ([image](../evidence/mouse/cursors/176886179.png))) |
| audio track | clip right edge (y 354–432) | custom ([image](../evidence/mouse/cursors/124847621.png)) | Click and drag to select audio | **shift**: Click and drag to move right selection boundary. (cursor custom ([image](../evidence/mouse/cursors/120127715.png))); **ctrl**: Click and drag to move right selection boundary. (cursor custom ([image](../evidence/mouse/cursors/120127715.png))); **ctrl+shift**: Click and drag to move right selection boundary. (cursor custom ([image](../evidence/mouse/cursors/120127715.png))) |
| audio track | waveform, inside selection | custom ([image](../evidence/mouse/cursors/124847621.png)) | Click and drag to select audio | **shift**: Click and drag to move left selection boundary. (cursor custom ([image](../evidence/mouse/cursors/33691989.png))); **ctrl**: Click and drag to move left selection boundary. (cursor custom ([image](../evidence/mouse/cursors/33691989.png))); **ctrl+shift**: Click and drag to move left selection boundary. (cursor custom ([image](../evidence/mouse/cursors/33691989.png))) |
| audio track | selection left edge | custom ([image](../evidence/mouse/cursors/33691989.png)) | Click and drag to move left selection boundary. |  |
| audio track | selection right edge | custom ([image](../evidence/mouse/cursors/120127715.png)) | Click and drag to move right selection boundary. |  |
| audio track | waveform, unselected | custom ([image](../evidence/mouse/cursors/124847621.png)) | Click and drag to select audio | **shift**: Click and drag to move right selection boundary. (cursor custom ([image](../evidence/mouse/cursors/120127715.png))); **ctrl**: Click and drag to move right selection boundary. (cursor custom ([image](../evidence/mouse/cursors/120127715.png))); **ctrl+shift**: Click and drag to move right selection boundary. (cursor custom ([image](../evidence/mouse/cursors/120127715.png))) |
| audio track | waveform near top (envelope line) | custom ([image](../evidence/mouse/cursors/124847621.png)) | Click and drag to select audio | **shift**: Click and drag to move right selection boundary. (cursor custom ([image](../evidence/mouse/cursors/120127715.png))); **ctrl**: Click and drag to move right selection boundary. (cursor custom ([image](../evidence/mouse/cursors/120127715.png))); **ctrl+shift**: Click and drag to move right selection boundary. (cursor custom ([image](../evidence/mouse/cursors/120127715.png))) |
| audio track | empty gap between two clips | custom ([image](../evidence/mouse/cursors/124847621.png)) | Click and drag to select audio | **shift**: Click and drag to move right selection boundary. (cursor custom ([image](../evidence/mouse/cursors/120127715.png))); **ctrl**: Click and drag to move right selection boundary. (cursor custom ([image](../evidence/mouse/cursors/120127715.png))); **ctrl+shift**: Click and drag to move right selection boundary. (cursor custom ([image](../evidence/mouse/cursors/120127715.png))) |
| audio track | second clip left edge (y 300–348) | custom ([image](../evidence/mouse/cursors/1309741527.png)) | Click and drag to move clip boundary in time | **alt**: Click and drag to stretch clip (cursor custom ([image](../evidence/mouse/cursors/45680081.png))) |
| audio track | second clip left edge (y 354–432) | custom ([image](../evidence/mouse/cursors/124847621.png)) | Click and drag to select audio | **shift**: Click and drag to move right selection boundary. (cursor custom ([image](../evidence/mouse/cursors/120127715.png))); **ctrl**: Click and drag to move right selection boundary. (cursor custom ([image](../evidence/mouse/cursors/120127715.png))); **ctrl+shift**: Click and drag to move right selection boundary. (cursor custom ([image](../evidence/mouse/cursors/120127715.png))) |
| audio track | track area after the last clip | custom ([image](../evidence/mouse/cursors/124847621.png)) | Click and drag to select audio | **shift**: Click and drag to move right selection boundary. (cursor custom ([image](../evidence/mouse/cursors/120127715.png))); **ctrl**: Click and drag to move right selection boundary. (cursor custom ([image](../evidence/mouse/cursors/120127715.png))); **ctrl+shift**: Click and drag to move right selection boundary. (cursor custom ([image](../evidence/mouse/cursors/120127715.png))) |
| audio track | audio track bottom border | size-ns | Click and drag to resize the track. |  |
| stereo track (spectrogram view) | stereo clip title bar | custom ([image](../evidence/mouse/cursors/151654415.png)) | Drag clips to reposition them. Hold Shift and drag to move all clips on the same track. |  |
| stereo track (spectrogram view) | spectrogram, left channel | custom ([image](../evidence/mouse/cursors/124847621.png)) | Click and drag to select audio |  |
| stereo track (spectrogram view) | spectrogram vertical scale (Hz) | cross | Drag to specify a zoom region. Right-click for menu. Ctrl+scroll to zoom. |  |
| stereo track (spectrogram view) | boundary between the two channels | size-ns | Click and drag to adjust relative size of stereo tracks, double-click to make heights equal | **ctrl**: Click and drag to select audio (cursor custom ([image](../evidence/mouse/cursors/124847621.png))); **alt**: Click and drag to select audio (cursor custom ([image](../evidence/mouse/cursors/124847621.png))); **ctrl+shift**: Click and drag to select audio (cursor custom ([image](../evidence/mouse/cursors/124847621.png))) |
| stereo track (spectrogram view) | spectrogram, right channel | custom ([image](../evidence/mouse/cursors/124847621.png)) | Click and drag to select audio |  |
| stereo track (spectrogram view) | stereo track bottom border | size-ns | Click and drag to resize the track. |  |
| label track | label track control panel | arrow | Ctrl+Click to select or deselect track. Drag up or down to change track order. |  |
| label track | label text box | custom ([image](../evidence/mouse/cursors/36704157.png)) | Click to edit label text | **ctrl**: Click and drag to select audio (cursor custom ([image](../evidence/mouse/cursors/124847621.png))); **ctrl+shift**: Click and drag to select audio (cursor custom ([image](../evidence/mouse/cursors/124847621.png))) |
| label track | label line (between ends) | custom ([image](../evidence/mouse/cursors/37554069.png)) | Drag label. Hold shift and drag to move all labels on the same track. |  |
| label track | label left end handle | arrow | Drag one or more label boundaries. |  |
| label track | label right end handle | arrow | Drag one or more label boundaries. |  |
| label track | label track empty area | custom ([image](../evidence/mouse/cursors/124847621.png)) | Click and drag to select audio |  |
| window | empty area below tracks | arrow | - |  |
| window | toolbar grip (Transport) | arrow | tooltip: Audacity Transport Toolbar |  |

## Envelope tool

| Region | Spot | Cursor | Hint (what click/drag does) | With modifiers |
|---|---|---|---|---|
| audio track | waveform, inside selection | custom ([image](../evidence/mouse/cursors/51515969.png)) | Click and drag to edit the amplitude envelope |  |
| audio track | waveform, unselected | custom ([image](../evidence/mouse/cursors/51515969.png)) | Click and drag to edit the amplitude envelope |  |
| audio track | selection left edge | custom ([image](../evidence/mouse/cursors/51515969.png)) | Click and drag to edit the amplitude envelope |  |
| audio track | waveform near top (envelope line) | custom ([image](../evidence/mouse/cursors/51515969.png)) | Click and drag to edit the amplitude envelope |  |
| audio track | clip title bar | custom ([image](../evidence/mouse/cursors/151654415.png)) | Drag clips to reposition them. Hold Shift and drag to move all clips on the same track. |  |
| audio track | clip left edge (y 300–348) | custom ([image](../evidence/mouse/cursors/1309741527.png)) | Click and drag to move clip boundary in time | **alt**: Click and drag to stretch clip (cursor custom ([image](../evidence/mouse/cursors/45680081.png))) |
| audio track | clip left edge (y 354–432) | custom ([image](../evidence/mouse/cursors/51515969.png)) | Click and drag to edit the amplitude envelope |  |
| audio track | empty gap between two clips | custom ([image](../evidence/mouse/cursors/51515969.png)) | Click and drag to edit the amplitude envelope |  |
| stereo track (spectrogram view) | spectrogram, left channel | arrow | - |  |
| time track | time track: speed envelope line | custom ([image](../evidence/mouse/cursors/51515969.png)) | Click and drag to warp playback time |  |
| label track | label line (between ends) | custom ([image](../evidence/mouse/cursors/37554069.png)) | Drag label. Hold shift and drag to move all labels on the same track. |  |

## Draw tool

| Region | Spot | Cursor | Hint (what click/drag does) | With modifiers |
|---|---|---|---|---|
| audio track | waveform, inside selection | custom ([image](../evidence/mouse/cursors/82576843.png)) | Click and drag to edit the samples | **alt**: Click and drag to edit the samples (cursor custom ([image](../evidence/mouse/cursors/303370557.png))) |
| audio track | waveform, unselected | custom ([image](../evidence/mouse/cursors/82576843.png)) | Click and drag to edit the samples | **alt**: Click and drag to edit the samples (cursor custom ([image](../evidence/mouse/cursors/303370557.png))) |
| audio track | selection left edge | custom ([image](../evidence/mouse/cursors/82576843.png)) | Click and drag to edit the samples | **alt**: Click and drag to edit the samples (cursor custom ([image](../evidence/mouse/cursors/303370557.png))) |
| audio track | waveform near top (envelope line) | custom ([image](../evidence/mouse/cursors/82576843.png)) | Click and drag to edit the samples | **alt**: Click and drag to edit the samples (cursor custom ([image](../evidence/mouse/cursors/303370557.png))) |
| audio track | clip title bar | custom ([image](../evidence/mouse/cursors/151654415.png)) | Drag clips to reposition them. Hold Shift and drag to move all clips on the same track. |  |
| audio track | clip left edge (y 300–348) | custom ([image](../evidence/mouse/cursors/1309741527.png)) | Click and drag to move clip boundary in time | **alt**: Click and drag to stretch clip (cursor custom ([image](../evidence/mouse/cursors/45680081.png))) |
| audio track | clip left edge (y 354–432) | custom ([image](../evidence/mouse/cursors/82576843.png)) | Click and drag to edit the samples | **alt**: Click and drag to edit the samples (cursor custom ([image](../evidence/mouse/cursors/303370557.png))) |
| audio track | empty gap between two clips | custom ([image](../evidence/mouse/cursors/82576843.png)) | Click and drag to edit the samples | **alt**: Click and drag to edit the samples (cursor custom ([image](../evidence/mouse/cursors/303370557.png))) |
| stereo track (spectrogram view) | spectrogram, left channel | arrow | - |  |
| time track | time track: speed envelope line | custom ([image](../evidence/mouse/cursors/51515969.png)) | Click and drag to warp playback time |  |
| label track | label line (between ends) | custom ([image](../evidence/mouse/cursors/37554069.png)) | Drag label. Hold shift and drag to move all labels on the same track. |  |

## Multi tool

| Region | Spot | Cursor | Hint (what click/drag does) | With modifiers |
|---|---|---|---|---|
| audio track | waveform, inside selection | custom ([image](../evidence/mouse/cursors/124847621.png)) | Multi-Tool Mode: Ctrl+P for Mouse and Keyboard Preferences. | **shift**: Click and drag to move left selection boundary. (cursor custom ([image](../evidence/mouse/cursors/33691989.png))); **ctrl**: Click and drag to move a track in time (cursor custom ([image](../evidence/mouse/cursors/160828655.png))); **ctrl+shift**: Click and drag to move a track in time (cursor custom ([image](../evidence/mouse/cursors/160828655.png))) |
| audio track | waveform, unselected | custom ([image](../evidence/mouse/cursors/124847621.png)) | Multi-Tool Mode: Ctrl+P for Mouse and Keyboard Preferences. | **shift**: Click and drag to move right selection boundary. (cursor custom ([image](../evidence/mouse/cursors/120127715.png))); **ctrl**: Click and drag to move a track in time (cursor custom ([image](../evidence/mouse/cursors/160828655.png))); **ctrl+shift**: Click and drag to move a track in time (cursor custom ([image](../evidence/mouse/cursors/160828655.png))) |
| audio track | selection left edge | custom ([image](../evidence/mouse/cursors/33691989.png)) | Click and drag to move left selection boundary. | **ctrl**: Click and drag to move a track in time (cursor custom ([image](../evidence/mouse/cursors/160828655.png))); **ctrl+shift**: Click and drag to move a track in time (cursor custom ([image](../evidence/mouse/cursors/160828655.png))) |
| audio track | waveform near top (envelope line) | custom ([image](../evidence/mouse/cursors/51515969.png)) | Click and drag to edit the amplitude envelope | **ctrl**: Click and drag to move a track in time (cursor custom ([image](../evidence/mouse/cursors/160828655.png))); **ctrl+shift**: Click and drag to move a track in time (cursor custom ([image](../evidence/mouse/cursors/160828655.png))) |
| audio track | clip title bar | custom ([image](../evidence/mouse/cursors/151654415.png)) | Drag clips to reposition them. Hold Shift and drag to move all clips on the same track. |  |
| audio track | clip left edge (y 300–312) | custom ([image](../evidence/mouse/cursors/1309741527.png)) | Click and drag to move clip boundary in time | **alt**: Click and drag to stretch clip (cursor custom ([image](../evidence/mouse/cursors/45680081.png))) |
| audio track | clip left edge (y 318–348) | custom ([image](../evidence/mouse/cursors/1309741527.png)) | Click and drag to move clip boundary in time | **ctrl**: Click and drag to move a track in time (cursor custom ([image](../evidence/mouse/cursors/160828655.png))); **alt**: Click and drag to stretch clip (cursor custom ([image](../evidence/mouse/cursors/45680081.png))); **ctrl+shift**: Click and drag to move a track in time (cursor custom ([image](../evidence/mouse/cursors/160828655.png))) |
| audio track | clip left edge (y 354–402) | custom ([image](../evidence/mouse/cursors/160828655.png)) | Click and drag to move a track in time |  |
| audio track | clip left edge (y 408) | custom ([image](../evidence/mouse/cursors/51515969.png)) | Click and drag to edit the amplitude envelope | **ctrl**: Click and drag to move a track in time (cursor custom ([image](../evidence/mouse/cursors/160828655.png))); **ctrl+shift**: Click and drag to move a track in time (cursor custom ([image](../evidence/mouse/cursors/160828655.png))) |
| audio track | clip left edge (y 414–432) | custom ([image](../evidence/mouse/cursors/160828655.png)) | Click and drag to move a track in time |  |
| audio track | empty gap between two clips | custom ([image](../evidence/mouse/cursors/124847621.png)) | Multi-Tool Mode: Ctrl+P for Mouse and Keyboard Preferences. | **shift**: Click and drag to move right selection boundary. (cursor custom ([image](../evidence/mouse/cursors/120127715.png))); **ctrl**: Click and drag to move a track in time (cursor custom ([image](../evidence/mouse/cursors/160828655.png))); **ctrl+shift**: Click and drag to move a track in time (cursor custom ([image](../evidence/mouse/cursors/160828655.png))) |
| stereo track (spectrogram view) | spectrogram, left channel | custom ([image](../evidence/mouse/cursors/124847621.png)) | Multi-Tool Mode: Ctrl+P for Mouse and Keyboard Preferences. | **ctrl**: Click and drag to move a track in time (cursor custom ([image](../evidence/mouse/cursors/160828655.png))); **ctrl+shift**: Click and drag to move a track in time (cursor custom ([image](../evidence/mouse/cursors/160828655.png))) |
| time track | time track: speed envelope line | custom ([image](../evidence/mouse/cursors/51515969.png)) | Click and drag to warp playback time |  |
| label track | label line (between ends) | custom ([image](../evidence/mouse/cursors/37554069.png)) | Drag label. Hold shift and drag to move all labels on the same track. |  |

## Mouse wheel

One notch down, then one up, at each spot, plain and with each modifier held. Read from the window's scroll bars (horizontal, vertical: range change = zoom, position change = scroll), the changed share of the screenshot, and the status bar.

| Region | Spot | Modifier | Wheel down | Wheel up |
|---|---|---|---|---|
| audio track | waveform | none | vertical scroll (27 -> 31) | vertical scroll (31 -> 27) |
| audio track | waveform | ctrl | horizontal zoom (scroll range 4205/1704 -> 3603/1704) | horizontal zoom (scroll range 3603/1704 -> 4205/1704) |
| audio track | waveform | shift | horizontal scroll (71 -> 121) | horizontal scroll (121 -> 71) |
| audio track | waveform | alt | vertical scroll (27 -> 31) | vertical scroll (31 -> 27) |
| audio track | waveform vertical scale | none | vertical scroll (27 -> 31); status: Stopped. | Right-click for menu. Ctrl+scroll to zoom. | no visible change |
| audio track | waveform vertical scale | ctrl | local change near the pointer (3.2 % of the box) | local change near the pointer (3.2 % of the box) |
| audio track | waveform vertical scale | shift | local change near the pointer (6.2 % of the box) | local change near the pointer (6.2 % of the box) |
| audio track | waveform vertical scale | alt | no visible change | no visible change |
| stereo track (spectrogram view) | spectrogram vertical scale (Hz) | none | no visible change | no visible change |
| stereo track (spectrogram view) | spectrogram vertical scale (Hz) | ctrl | local change near the pointer (2.7 % of the box) | local change near the pointer (2.7 % of the box) |
| stereo track (spectrogram view) | spectrogram vertical scale (Hz) | shift | local change near the pointer (6.3 % of the box) | local change near the pointer (6.3 % of the box) |
| stereo track (spectrogram view) | spectrogram vertical scale (Hz) | alt | no visible change | no visible change |
| timeline | timeline ruler | none | no visible change | no visible change |
| timeline | timeline ruler | ctrl | status: Stopped. | Click and drag to select audio | no visible change |
| timeline | timeline ruler | shift | no visible change | status: Stopped. | Click and drag to select audio |
| timeline | timeline ruler | alt | status: Stopped. | Click and drag to select audio | no visible change |
| track control panel | track control panel: gain slider | none | vertical scroll (31 -> 35); status: Stopped. | Pan: Center | vertical scroll (35 -> 31); status: Stopped. | Effects |
| track control panel | track control panel: gain slider | ctrl | horizontal zoom (scroll range 4205/1704 -> 3603/1704) | horizontal zoom (scroll range 3603/1704 -> 4205/1704) |
| track control panel | track control panel: gain slider | shift | horizontal scroll (85 -> 135) | horizontal scroll (135 -> 85) |
| track control panel | track control panel: gain slider | alt | vertical scroll (31 -> 35); status: Stopped. | Pan: Center | vertical scroll (35 -> 31); status: Stopped. | Effects |
| time track | time track body | none | vertical scroll (31 -> 35); status: Stopped. | Click and drag to select audio | vertical scroll (35 -> 31) |
| time track | time track body | ctrl | horizontal zoom (scroll range 4205/1704 -> 3603/1704) | horizontal zoom (scroll range 3603/1704 -> 4205/1704) |
| time track | time track body | shift | horizontal scroll (71 -> 121) | horizontal scroll (121 -> 71) |
| time track | time track body | alt | vertical scroll (31 -> 35); status: Stopped. | Click and drag to select audio | vertical scroll (35 -> 31); status: Stopped. | Drag label. Hold shift and drag to move all labels on the same track. (Esc to cancel) |

## Right-click menus

**timeline ruler**

- Minutes and Seconds ✓
- Beats and Measures
- Setting a loop region also makes an audio selection *(disabled here)*
- Enable Looping
- Clear Loop
- Set Loop To Selection
- Scroll view to playhead ✓
- Continuous scrolling

**time track**: no menu

**audio track control panel**

- Rename Track...
- Move Track Up
- Move Track Down
- Move Track to Top
- Move Track to Bottom
- Multi-view
- Waveform ✓
- Spectrogram
- Wave Color:
  - Instrument 1 ✓
  - Instrument 2
  - Instrument 3
  - Instrument 4
- Make Stereo Track *(disabled here)*
- Swap Stereo Channels *(disabled here)*
- Split Stereo Track *(disabled here)*
- Split Stereo to Mono *(disabled here)*
- Format:
  - 16-bit PCM
  - 24-bit PCM
  - 32-bit float ✓
- Rate:
  - 8000 Hz
  - 11025 Hz
  - 16000 Hz
  - 22050 Hz
  - 44100 Hz ✓
  - 48000 Hz
  - 88200 Hz
  - 96000 Hz
  - 176400 Hz
  - 192000 Hz
  - 352800 Hz
  - 384000 Hz
  - Other...

**waveform vertical scale**

- Linear (amp) ✓
- Logarithmic (dB)
- Linear (dB)
- Zoom In
- Zoom Out
- Reset Zoom
- Half Wave

**clip title bar**

- Cut `Ctrl+X`
- Copy `Ctrl+C`
- Paste `Ctrl+V`
- Split Clip `Ctrl+I`
- Join Clips `Ctrl+J` *(disabled here)*
- Mute/Unmute Track `Shift+U`
- Rename Clip... `Ctrl+F2`
- Pitch and Speed... `Ctrl+Shift+P`
- Render Pitch and Speed *(disabled here)*

**waveform, inside selection**

- Cut `Ctrl+X`
- Copy `Ctrl+C`
- Paste `Ctrl+V`
- Split Clip `Ctrl+I`
- Join Clips `Ctrl+J` *(disabled here)*
- Mute/Unmute Track `Shift+U`
- Rename Clip... `Ctrl+F2`
- Pitch and Speed... `Ctrl+Shift+P`
- Render Pitch and Speed *(disabled here)*

**audio track, between clips**

- Paste `Ctrl+V`
- Mute/Unmute Track `Shift+U`

**spectrogram**

- Cut `Ctrl+X`
- Copy `Ctrl+C`
- Paste `Ctrl+V`
- Split Clip `Ctrl+I`
- Join Clips `Ctrl+J` *(disabled here)*
- Mute/Unmute Track `Shift+U`
- Rename Clip... `Ctrl+F2`
- Pitch and Speed... `Ctrl+Shift+P`
- Render Pitch and Speed *(disabled here)*

**spectrogram vertical scale**

- Linear
- Logarithmic
- Mel ✓
- Bark
- ERB
- Period
- Zoom In
- Zoom Out
- Zoom to Fit
- Reset Zoom

**label text box**: no menu

**label track control panel**

- Rename Track...
- Move Track Up
- Move Track Down *(disabled here)*
- Move Track to Top
- Move Track to Bottom *(disabled here)*
- Font...

**label track empty area**: no menu

**toolbar grip (Transport)**: no menu

**empty area below tracks**

- Add Mono Track
- Add Stereo Track
- Add Label Track
- Export Audio... `Ctrl+Shift+E`
- Select All `Ctrl+A`


## Toolbar controls (hover)

| Control | Tooltip / hint |
|---|---|
| Audio Setup | Audio Setup |
| Pause | Pause (P) |
| Play | Play (Space) / Play Once (Shift+Space) |
| Stop | Stop |
| Skip to Start | Skip to Start (Home) / Select to Start (Shift+Home) |
| Skip to End | Skip to End (End) / Select to End (Shift+End) |
| Record | Record (R) / Record New Track (Shift+R) |
| Enable Looping | Enable Looping (L) |
| Cut | Cut (Ctrl+X) |
| Copy | Copy (Ctrl+C) |
| Paste | Paste (Ctrl+V) |
| Delete | Delete (Ctrl+K) |
| MME | Audio Host - MME |
| Microphone (Realtek(R) Audio) | Recording Device - Microphone (Realtek(R) Audio) |
| 2 (Stereo) Recording Channels | Recording Channels - 2 (Stereo) Recording Channels |
| Realtek HD Audio 2nd output (Re | Playback Device - Realtek HD Audio 2nd output (Re |
| Zoom In | Zoom In (Ctrl+1) |
| Zoom Out | Zoom Out (Ctrl+3) |
| Zoom to Selection | Fit selection to width (Ctrl+E) |
| Fit to Width | Fit project to width (Ctrl+F) |
| Zoom Toggle | Zoom Toggle (Shift+Z) |
| Trim audio outside selection | Trim audio outside selection (Ctrl+T) |
| Silence audio selection | Silence audio selection (Ctrl+L) |
| Undo | Undo (Ctrl+Z) |
| Redo | Redo (Ctrl+Y) |
| Meter-Play | Playback Level: 100% |
| wxWindowNR | Playback Meter |
| Share Audio | Share Audio |
| Get Effects | Get Effects |
| Selection Tool | Selection Tool (F1) |
| Envelope Tool | Envelope Tool (F2) |
| Draw Tool | Draw Tool (F3) |
| Multi-Tool | Multi-Tool (F6) |
| Timeline Options | Timeline Options |
| Play at selected speed | Play-at-Speed / Play-at-Speed Once |

## Mouse behaviours the app describes but that were not located here (29 of 50)

These come from the app's own help strings. They apply to elements or states not present during the probe (e.g. stereo tracks, spectrogram view, time tracks, scrubbing, other dialogs). Treat them as described, not observed.

- Click and drag to adjust frequency bandwidth.  *(click, drag)*
- Click and drag to adjust sizes of sub-views, double-click to split evenly  *(click, double-click, drag)*
- Click and drag to adjust, double-click to reset  *(click, double-click, drag)*
- Click and drag to move bottom selection frequency.  *(click, drag)*
- Click and drag to move center selection frequency to a spectral peak.  *(click, drag)*
- Click and drag to move center selection frequency.  *(click, drag)*
- Click and drag to move top selection frequency.  *(click, drag)*
- Click and drag to rearrange sub-views  *(click, drag)*
- Click and drag to resize toolbar  *(click, drag)*
- Click and drag to select text  *(click, drag)*
- Click and drag to set frequency bandwidth.  *(click, drag)*
- Click and drag to stretch selected region.  *(click, drag)*
- Click or drag to begin Scrub  *(click, drag)*
- Click or drag to begin Seek  *(click, drag)*
- Click to Zoom In, Shift-Click to Zoom Out  *(click; shift)*
- Click to change clip pitch, Cmd + click to reset.  *(click; cmd)*
- Click to change clip pitch, Ctrl + click to reset.  *(click; ctrl)*
- Click to change clip speed, Cmd + click to reset.  *(click; cmd)*
- Click to change clip speed, Ctrl + click to reset.  *(click; ctrl)*
- Click to reset clip pitch.  *(click)*
- Click to reset clip speed.  *(click)*
- Click to vertically zoom in. Shift-click to zoom out. Drag to specify a zoom region.  *(click, drag; shift)*
- Drag label boundary.  *(drag)*
- Drag to Seek. Release and move to Scrub.  *(drag)*
- Drag to Seek. Release to stop seeking.  *(drag)*
- Drag to Zoom Into Region, Right-Click to Zoom Out  *(drag, right-click)*
- Left-Click to expand, Right-Click to remove  *(click, right-click)*
- Move to Scrub. Drag to Seek.  *(drag)*
- Press F2 or double click to edit cell contents.  *(double-click)*
