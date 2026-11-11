# Command preconditions (observed)

Each command's enabled state was read from the live menu bar. State 1 is the base; every other state is the base rebuilt from scratch plus **one** change, so a difference from the base is caused by that change.

1. **base**: one mono audio track, nothing selected
2. **no-tracks**: the project has no tracks
3. **audio-selected**: audio is selected
4. **stereo-track**: a second, stereo track exists
5. **label-track**: a label track with one label exists
6. **time-track**: a time track exists
7. **labels-and-audio-selected**: a label track with a label exists and all tracks are selected
8. **stereo-selected**: a second, stereo track exists and all tracks are selected
9. **redo-available**: the last edit was undone (here the import, so the project is also empty)
10. **playing**: playback is running
11. **clipboard-filled**: the clipboard holds audio

**Settings that change these results** (captured with the defaults shown):
- Preferences > Tracks Behaviors > "Select all audio, if selection required" (off): when on, commands that need a selection run on all audio when nothing is selected, so they show as available without a selection
- View > Extra Menus (on for this capture): adds the Extra menu; off by default

**Not captured:**
- an empty clipboard after clipboard-filled (the clipboard cannot be emptied again, so that state comes last)
- nothing to undo (the base always has its import to undo)
- recording (it would use the microphone)
- zoomed fully in or out
- keyboard focus in a text field (label text, dialog field)
- a selection spanning two clips (Join)
- an effect already applied (Repeat Last Effect)
- the clipboard's content before the run: it lives for the whole app session, so the base may already have something to paste

**Command** is the primary menu path (other menus showing the same command are listed in preconditions.csv `also_at`); the join key with the other outputs is the `key` column of preconditions.csv.

| Command | Shortcut | 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9 | 10 | 11 | Given (derived) |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| File > New | `Ctrl+N` | ● | ● | ● | ● | ● | ● | ● | ● | ● | ○ | ● | available in the base state; unavailable when: playback is running |
| File > Open... | `Ctrl+O` | ● | ● | ● | ● | ● | ● | ● | ● | ● | ○ | ● | available in the base state; unavailable when: playback is running |
| File > Open From Cloud... |  | ● | ● | ● | ● | ● | ● | ● | ● | ● | ● | ● | always available |
| File > Save Project > Save Project | `Ctrl+S` | ● | ● | ● | ● | ● | ● | ● | ● | ● | ○ | ● | available in the base state; unavailable when: playback is running |
| File > Save Project > Save Project As... |  | ● | ● | ● | ● | ● | ● | ● | ● | ● | ○ | ● | available in the base state; unavailable when: playback is running |
| File > Save Project > Backup Project... |  | ● | ● | ● | ● | ● | ● | ● | ● | ● | ○ | ● | available in the base state; unavailable when: playback is running |
| File > Save To Cloud... |  | ● | ● | ● | ● | ● | ● | ● | ● | ● | ● | ● | always available |
| File > Update Cloud Audio Preview |  | ○ | ○ | ○ | ○ | ○ | ○ | ○ | ○ | ○ | ○ | ○ | disabled in every captured state (needs a condition not captured) |
| File > Export Audio... | `Ctrl+Shift+E` | ● | ○ | ● | ● | ● | ● | ● | ● | ○ | ○ | ● | available in the base state; unavailable when: the project has no tracks | the last edit was undone (here the import, so the project is also empty) | playback is running |
| File > Export Other > Export Labels... |  | ○ | ○ | ○ | ○ | ○ | ○ | ● | ○ | ○ | ○ | ○ | requires: a label track with a label exists and all tracks are selected |
| File > Export Other > Export MIDI... |  | ○ | ○ | ○ | ○ | ○ | ○ | ○ | ○ | ○ | ○ | ○ | disabled in every captured state (needs a condition not captured) |
| File > Import > Audio... | `Ctrl+Shift+I` | ● | ● | ● | ● | ● | ● | ● | ● | ● | ○ | ● | available in the base state; unavailable when: playback is running |
| File > Import > MIDI... |  | ● | ● | ● | ● | ● | ● | ● | ● | ● | ○ | ● | available in the base state; unavailable when: playback is running |
| File > Import > Labels... |  | ● | ● | ● | ● | ● | ● | ● | ● | ● | ○ | ● | available in the base state; unavailable when: playback is running |
| File > Import > Raw Data... |  | ● | ● | ● | ● | ● | ● | ● | ● | ● | ○ | ● | available in the base state; unavailable when: playback is running |
| File > Share Audio... |  | ● | ○ | ● | ● | ● | ● | ● | ● | ○ | ● | ● | available in the base state; unavailable when: the project has no tracks | the last edit was undone (here the import, so the project is also empty) |
| File > Close Project | `Ctrl+W` | ● | ● | ● | ● | ● | ● | ● | ● | ● | ○ | ● | available in the base state; unavailable when: playback is running |
| File > Quit Audacity | `Ctrl+Q` | ● | ● | ● | ● | ● | ● | ● | ● | ● | ● | ● | always available |
| Edit > Undo Import | `Ctrl+Z` | ● | ● | ● | ● | ● | ● | ● | ● | ● | ○ | ● | available in the base state; unavailable when: playback is running |
| Edit > Redo | `Ctrl+Y` | ○ | ○ | ○ | ○ | ○ | ○ | ○ | ○ | ● | ○ | ○ | requires: the last edit was undone (here the import, so the project is also empty) |
| Edit > Cut | `Ctrl+X` | ● | ○ | ● | ● | ● | ● | ● | ● | ○ | ○ | ● | available in the base state; unavailable when: the project has no tracks | the last edit was undone (here the import, so the project is also empty) | playback is running |
| Edit > Delete | `Ctrl+K` | ● | ○ | ● | ● | ● | ● | ● | ● | ○ | ○ | ● | available in the base state; unavailable when: the project has no tracks | the last edit was undone (here the import, so the project is also empty) | playback is running |
| Edit > Copy | `Ctrl+C` | ● | ○ | ● | ● | ● | ● | ● | ● | ○ | ○ | ● | available in the base state; unavailable when: the project has no tracks | the last edit was undone (here the import, so the project is also empty) | playback is running |
| Edit > Paste | `Ctrl+V` | ● | ● | ● | ● | ● | ● | ● | ● | ● | ○ | ● | available in the base state; unavailable when: playback is running |
| Edit > Duplicate | `Ctrl+D` | ● | ○ | ● | ● | ● | ● | ● | ● | ○ | ○ | ● | available in the base state; unavailable when: the project has no tracks | the last edit was undone (here the import, so the project is also empty) | playback is running |
| Edit > Remove Special > Cut and leave gap | `Ctrl+Alt+X` | ● | ○ | ● | ● | ● | ● | ● | ● | ○ | ○ | ● | available in the base state; unavailable when: the project has no tracks | the last edit was undone (here the import, so the project is also empty) | playback is running |
| Edit > Remove Special > Delete and leave gap | `Ctrl+Alt+K` | ● | ○ | ● | ● | ● | ● | ● | ● | ○ | ○ | ● | available in the base state; unavailable when: the project has no tracks | the last edit was undone (here the import, so the project is also empty) | playback is running |
| Edit > Remove Special > Silence Audio | `Ctrl+L` | ● | ○ | ● | ● | ● | ● | ● | ● | ○ | ○ | ● | available in the base state; unavailable when: the project has no tracks | the last edit was undone (here the import, so the project is also empty) | playback is running |
| Edit > Remove Special > Trim Audio | `Ctrl+T` | ● | ○ | ● | ● | ● | ● | ● | ● | ○ | ○ | ● | available in the base state; unavailable when: the project has no tracks | the last edit was undone (here the import, so the project is also empty) | playback is running |
| Edit > Audio Clips > Split | `Ctrl+I` | ● | ○ | ● | ● | ● | ● | ● | ● | ○ | ○ | ● | available in the base state; unavailable when: the project has no tracks | the last edit was undone (here the import, so the project is also empty) | playback is running |
| Edit > Audio Clips > Split New |  | ● | ○ | ● | ● | ● | ● | ● | ● | ○ | ○ | ● | available in the base state; unavailable when: the project has no tracks | the last edit was undone (here the import, so the project is also empty) | playback is running |
| Edit > Audio Clips > Join | `Ctrl+J` | ○ | ○ | ○ | ○ | ○ | ○ | ○ | ○ | ○ | ○ | ○ | disabled in every captured state (needs a condition not captured) |
| Edit > Audio Clips > Detach at Silences |  | ● | ○ | ● | ● | ● | ● | ● | ● | ○ | ○ | ● | available in the base state; unavailable when: the project has no tracks | the last edit was undone (here the import, so the project is also empty) | playback is running |
| Edit > Audio Clips > Pitch and Speed... | `Ctrl+Shift+P` | ● | ● | ● | ● | ● | ● | ● | ● | ● | ● | ● | always available |
| Edit > Audio Clips > Pitch Down | `Alt+Down` | ○ | ○ | ● | ○ | ○ | ○ | ○ | ○ | ○ | ○ | ○ | requires: audio is selected |
| Edit > Audio Clips > Pitch Up | `Alt+Up` | ○ | ○ | ● | ○ | ○ | ○ | ○ | ○ | ○ | ○ | ○ | requires: audio is selected |
| Edit > Audio Clips > Rename Clip... | `Ctrl+F2` | ○ | ○ | ● | ○ | ○ | ○ | ○ | ○ | ○ | ○ | ○ | requires: audio is selected |
| Edit > Audio Clips > Render Pitch and Speed |  | ○ | ○ | ○ | ○ | ○ | ○ | ○ | ○ | ○ | ○ | ○ | disabled in every captured state (needs a condition not captured) |
| Edit > Labels > Label Editor |  | ● | ● | ● | ● | ● | ● | ● | ● | ● | ○ | ● | available in the base state; unavailable when: playback is running |
| Edit > Labels > Add Label at Selection | `Ctrl+B` | ● | ● | ● | ● | ● | ● | ● | ● | ● | ● | ● | always available |
| Edit > Labels > Add Label at Playback Position | `Ctrl+M` | ○ | ○ | ○ | ○ | ○ | ○ | ○ | ○ | ○ | ● | ○ | requires: playback is running |
| Edit > Labels > Paste Text to New Label |  | ● | ● | ● | ● | ● | ● | ● | ● | ● | ○ | ● | available in the base state; unavailable when: playback is running |
| Edit > Labels > Typing Creates New Labels |  | ● | ● | ● | ● | ● | ● | ● | ● | ● | ● | ● | always available |
| Edit > Labeled Audio > Cut |  | ○ | ○ | ○ | ○ | ○ | ○ | ● | ○ | ○ | ○ | ○ | requires: a label track with a label exists and all tracks are selected |
| Edit > Labeled Audio > Delete |  | ○ | ○ | ○ | ○ | ○ | ○ | ● | ○ | ○ | ○ | ○ | requires: a label track with a label exists and all tracks are selected |
| Edit > Labeled Audio > Cut and leave gap | `Alt+Shift+X` | ○ | ○ | ○ | ○ | ○ | ○ | ● | ○ | ○ | ○ | ○ | requires: a label track with a label exists and all tracks are selected |
| Edit > Labeled Audio > Delete and leave gap | `Alt+Shift+K` | ○ | ○ | ○ | ○ | ○ | ○ | ● | ○ | ○ | ○ | ○ | requires: a label track with a label exists and all tracks are selected |
| Edit > Labeled Audio > Silence Audio |  | ○ | ○ | ○ | ○ | ○ | ○ | ● | ○ | ○ | ○ | ○ | requires: a label track with a label exists and all tracks are selected |
| Edit > Labeled Audio > Copy | `Alt+Shift+C` | ○ | ○ | ○ | ○ | ○ | ○ | ● | ○ | ○ | ○ | ○ | requires: a label track with a label exists and all tracks are selected |
| Edit > Labeled Audio > Split |  | ○ | ○ | ○ | ○ | ○ | ○ | ● | ○ | ○ | ○ | ○ | requires: a label track with a label exists and all tracks are selected |
| Edit > Labeled Audio > Join |  | ○ | ○ | ○ | ○ | ○ | ○ | ● | ○ | ○ | ○ | ○ | requires: a label track with a label exists and all tracks are selected |
| Edit > Labeled Audio > Detach at Silences | `Alt+Shift+J` | ○ | ○ | ○ | ○ | ○ | ○ | ● | ○ | ○ | ○ | ○ | requires: a label track with a label exists and all tracks are selected |
| Edit > Metadata Editor |  | ● | ● | ● | ● | ● | ● | ● | ● | ● | ○ | ● | available in the base state; unavailable when: playback is running |
| Edit > Preferences | `Ctrl+P` | ● | ● | ● | ● | ● | ● | ● | ● | ● | ○ | ● | available in the base state; unavailable when: playback is running |
| Select > All | `Ctrl+A` | ● | ○ | ● | ● | ● | ● | ● | ● | ○ | ● | ● | available in the base state; unavailable when: the project has no tracks | the last edit was undone (here the import, so the project is also empty) |
| Select > None |  | ● | ○ | ● | ● | ● | ● | ● | ● | ○ | ● | ● | available in the base state; unavailable when: the project has no tracks | the last edit was undone (here the import, so the project is also empty) |
| Select > Tracks > In All Tracks | `Ctrl+Shift+K` | ● | ○ | ● | ● | ● | ● | ● | ● | ○ | ● | ● | available in the base state; unavailable when: the project has no tracks | the last edit was undone (here the import, so the project is also empty) |
| Select > Tracks > In All Sync-Locked Tracks | `Ctrl+Shift+Y` | ○ | ○ | ○ | ○ | ○ | ○ | ○ | ○ | ○ | ○ | ○ | disabled in every captured state (needs a condition not captured) |
| Select > Region > Left at Playback Position | ` [` | ● | ○ | ● | ● | ● | ● | ● | ● | ○ | ● | ● | available in the base state; unavailable when: the project has no tracks | the last edit was undone (here the import, so the project is also empty) |
| Select > Region > Right at Playback Position | ` ]` | ● | ○ | ● | ● | ● | ● | ● | ● | ○ | ● | ● | available in the base state; unavailable when: the project has no tracks | the last edit was undone (here the import, so the project is also empty) |
| Select > Region > Track Start to Cursor | `Shift+J` | ● | ● | ● | ● | ● | ● | ● | ● | ● | ● | ● | always available |
| Select > Region > Cursor to Track End | `Shift+K` | ● | ● | ● | ● | ● | ● | ● | ● | ● | ● | ● | always available |
| Select > Region > Track Start to End |  | ● | ● | ● | ● | ● | ● | ● | ● | ● | ● | ● | always available |
| Select > Region > Store Selection |  | ● | ○ | ● | ● | ● | ● | ● | ● | ○ | ● | ● | available in the base state; unavailable when: the project has no tracks | the last edit was undone (here the import, so the project is also empty) |
| Select > Region > Retrieve Selection |  | ● | ○ | ● | ● | ● | ● | ● | ● | ○ | ● | ● | available in the base state; unavailable when: the project has no tracks | the last edit was undone (here the import, so the project is also empty) |
| Select > Spectral > Toggle Spectral Selection | `Q` | ● | ○ | ● | ● | ● | ● | ● | ● | ○ | ● | ● | available in the base state; unavailable when: the project has no tracks | the last edit was undone (here the import, so the project is also empty) |
| Select > Spectral > Next Higher Peak Frequency |  | ● | ○ | ● | ● | ● | ● | ● | ● | ○ | ● | ● | available in the base state; unavailable when: the project has no tracks | the last edit was undone (here the import, so the project is also empty) |
| Select > Spectral > Next Lower Peak Frequency |  | ● | ○ | ● | ● | ● | ● | ● | ● | ○ | ● | ● | available in the base state; unavailable when: the project has no tracks | the last edit was undone (here the import, so the project is also empty) |
| Select > Audio Clips > Previous Clip Boundary to Cursor |  | ● | ○ | ● | ● | ● | ● | ● | ● | ○ | ● | ● | available in the base state; unavailable when: the project has no tracks | the last edit was undone (here the import, so the project is also empty) |
| Select > Audio Clips > Cursor to Next Clip Boundary |  | ● | ○ | ● | ● | ● | ● | ● | ● | ○ | ● | ● | available in the base state; unavailable when: the project has no tracks | the last edit was undone (here the import, so the project is also empty) |
| Select > Audio Clips > Previous Clip | `Alt+,` | ● | ○ | ● | ● | ● | ● | ● | ● | ○ | ● | ● | available in the base state; unavailable when: the project has no tracks | the last edit was undone (here the import, so the project is also empty) |
| Select > Audio Clips > Next Clip | `Alt+.` | ● | ○ | ● | ● | ● | ● | ● | ● | ○ | ● | ● | available in the base state; unavailable when: the project has no tracks | the last edit was undone (here the import, so the project is also empty) |
| Select > Cursor to Stored Cursor Position |  | ● | ○ | ● | ● | ● | ● | ● | ● | ○ | ● | ● | available in the base state; unavailable when: the project has no tracks | the last edit was undone (here the import, so the project is also empty) |
| Select > Store Cursor Position |  | ● | ○ | ● | ● | ● | ● | ● | ● | ○ | ● | ● | available in the base state; unavailable when: the project has no tracks | the last edit was undone (here the import, so the project is also empty) |
| Select > At Zero Crossings | `Z` | ● | ○ | ● | ● | ● | ● | ● | ● | ○ | ● | ● | available in the base state; unavailable when: the project has no tracks | the last edit was undone (here the import, so the project is also empty) |
| View > Zoom > Zoom In | `Ctrl+1` | ● | ○ | ● | ● | ● | ● | ● | ● | ○ | ● | ● | available in the base state; unavailable when: the project has no tracks | the last edit was undone (here the import, so the project is also empty) |
| View > Zoom > Zoom Normal | `Ctrl+2` | ● | ○ | ● | ● | ● | ● | ● | ● | ○ | ● | ● | available in the base state; unavailable when: the project has no tracks | the last edit was undone (here the import, so the project is also empty) |
| View > Zoom > Zoom Out | `Ctrl+3` | ● | ○ | ● | ● | ● | ● | ● | ● | ○ | ● | ● | available in the base state; unavailable when: the project has no tracks | the last edit was undone (here the import, so the project is also empty) |
| View > Zoom > Zoom to Selection | `Ctrl+E` | ● | ○ | ● | ● | ● | ● | ● | ● | ● | ● | ● | available in the base state; unavailable when: the project has no tracks ⚠ availability differs from its 4 menu siblings; check before treating as a rule |
| View > Zoom > Zoom Toggle | `Shift+Z` | ● | ○ | ● | ● | ● | ● | ● | ● | ○ | ● | ● | available in the base state; unavailable when: the project has no tracks | the last edit was undone (here the import, so the project is also empty) |
| View > Track Size > Fit to Width | `Ctrl+F` | ● | ○ | ● | ● | ● | ● | ● | ● | ○ | ● | ● | available in the base state; unavailable when: the project has no tracks | the last edit was undone (here the import, so the project is also empty) |
| View > Track Size > Fit to Height | `Ctrl+Shift+F` | ● | ○ | ● | ● | ● | ● | ● | ● | ○ | ● | ● | available in the base state; unavailable when: the project has no tracks | the last edit was undone (here the import, so the project is also empty) |
| View > Track Size > Collapse All Tracks | `Ctrl+Shift+C` | ● | ○ | ● | ● | ● | ● | ● | ● | ○ | ● | ● | available in the base state; unavailable when: the project has no tracks | the last edit was undone (here the import, so the project is also empty) |
| View > Track Size > Expand Collapsed Tracks | `Ctrl+Shift+X` | ● | ○ | ● | ● | ● | ● | ● | ● | ○ | ● | ● | available in the base state; unavailable when: the project has no tracks | the last edit was undone (here the import, so the project is also empty) |
| View > Skip to > Selection Start |  | ● | ○ | ● | ● | ● | ● | ● | ● | ● | ● | ● | available in the base state; unavailable when: the project has no tracks |
| View > Skip to > Selection End |  | ● | ○ | ● | ● | ● | ● | ● | ● | ● | ● | ● | available in the base state; unavailable when: the project has no tracks |
| View > History |  | ● | ● | ● | ● | ● | ● | ● | ● | ● | ○ | ● | available in the base state; unavailable when: playback is running ⚠ availability differs from its 3 menu siblings; check before treating as a rule |
| View > Mixer |  | ● | ○ | ● | ● | ● | ● | ● | ● | ○ | ● | ● | available in the base state; unavailable when: the project has no tracks | the last edit was undone (here the import, so the project is also empty) ⚠ availability differs from its 3 menu siblings; check before treating as a rule |
| View > Toolbars > Reset Toolbars |  | ● | ● | ● | ● | ● | ● | ● | ● | ● | ● | ● | always available |
| View > Toolbars > Transport Toolbar |  | ● | ● | ● | ● | ● | ● | ● | ● | ● | ● | ● | always available; checked in every captured state; default: on |
| View > Toolbars > Tools Toolbar |  | ● | ● | ● | ● | ● | ● | ● | ● | ● | ● | ● | always available; checked in every captured state; default: on |
| View > Toolbars > Recording Meter Toolbar |  | ● | ● | ● | ● | ● | ● | ● | ● | ● | ● | ● | always available; checked in every captured state; default: on |
| View > Toolbars > Playback Meter Toolbar |  | ● | ● | ● | ● | ● | ● | ● | ● | ● | ● | ● | always available; checked in every captured state; default: on |
| View > Toolbars > Edit Toolbar |  | ● | ● | ● | ● | ● | ● | ● | ● | ● | ● | ● | always available; checked in every captured state; default: on |
| View > Toolbars > Cut/Copy/Paste Toolbar |  | ● | ● | ● | ● | ● | ● | ● | ● | ● | ● | ● | always available; checked in every captured state; default: off |
| View > Toolbars > Play-at-Speed Toolbar |  | ● | ● | ● | ● | ● | ● | ● | ● | ● | ● | ● | always available; checked in every captured state; default: on |
| View > Toolbars > Device Toolbar |  | ● | ● | ● | ● | ● | ● | ● | ● | ● | ● | ● | always available; checked in every captured state; default: off |
| View > Toolbars > Selection Toolbar |  | ● | ● | ● | ● | ● | ● | ● | ● | ● | ● | ● | always available; checked in every captured state; default: on |
| View > Toolbars > Time Toolbar |  | ● | ● | ● | ● | ● | ● | ● | ● | ● | ● | ● | always available; checked in every captured state; default: on |
| View > Toolbars > Spectral Selection Toolbar |  | ● | ● | ● | ● | ● | ● | ● | ● | ● | ● | ● | always available; checked in every captured state; default: off |
| View > Toolbars > Share Audio Toolbar |  | ● | ● | ● | ● | ● | ● | ● | ● | ● | ● | ● | always available; checked in every captured state; default: on |
| View > Toolbars > Audio Setup Toolbar |  | ● | ● | ● | ● | ● | ● | ● | ● | ● | ● | ● | always available; checked in every captured state; default: on |
| View > Toolbars > Snapping Toolbar |  | ● | ● | ● | ● | ● | ● | ● | ● | ● | ● | ● | always available; checked in every captured state; default: on |
| View > Toolbars > Time Signature Toolbar |  | ● | ● | ● | ● | ● | ● | ● | ● | ● | ● | ● | always available; checked in every captured state; default: on |
| View > Timeline > Minutes and Seconds |  | ● | ● | ● | ● | ● | ● | ● | ● | ● | ● | ● | always available; checked in every captured state; default: on |
| View > Timeline > Beats and Measures |  | ● | ● | ● | ● | ● | ● | ● | ● | ● | ● | ● | always available |
| View > Extra Menus |  | ● | ● | ● | ● | ● | ● | ● | ● | ● | ● | ● | always available; checked in every captured state; default: off |
| View > Show Clipping in Waveform |  | ● | ● | ● | ● | ● | ● | ● | ● | ● | ● | ● | always available |
| View > Show RMS in Waveform |  | ● | ● | ● | ● | ● | ● | ● | ● | ● | ● | ● | always available |
| Transport > Playing > Play/Stop | `Space` | ● | ● | ● | ● | ● | ● | ● | ● | ● | ● | ● | always available |
| Transport > Playing > Play/Stop and Set Cursor | `X` | ● | ● | ● | ● | ● | ● | ● | ● | ● | ● | ● | always available |
| Transport > Playing > Play Once/Stop | `Shift+Space` | ● | ● | ● | ● | ● | ● | ● | ● | ● | ● | ● | always available |
| Transport > Playing > Pause | `P` | ● | ● | ● | ● | ● | ● | ● | ● | ● | ● | ● | always available |
| Transport > Recording > Record | `R` | ● | ● | ● | ● | ● | ● | ● | ● | ● | ○ | ● | available in the base state; unavailable when: playback is running |
| Transport > Recording > Record New Track | `Shift+R` | ● | ● | ● | ● | ● | ● | ● | ● | ● | ○ | ● | available in the base state; unavailable when: playback is running |
| Transport > Recording > Timer Record... | `Shift+T` | ● | ● | ● | ● | ● | ● | ● | ● | ● | ○ | ● | available in the base state; unavailable when: playback is running |
| Transport > Recording > Punch and Roll Record | `Shift+D` | ● | ○ | ● | ● | ● | ● | ● | ● | ○ | ○ | ● | available in the base state; unavailable when: the project has no tracks | the last edit was undone (here the import, so the project is also empty) | playback is running ⚠ availability differs from its 3 menu siblings; check before treating as a rule |
| Transport > Scrubbing > Scrub |  | ● | ○ | ● | ● | ● | ● | ● | ● | ○ | ● | ● | available in the base state; unavailable when: the project has no tracks | the last edit was undone (here the import, so the project is also empty) |
| Transport > Scrubbing > Seek |  | ● | ○ | ● | ● | ● | ● | ● | ● | ○ | ● | ● | available in the base state; unavailable when: the project has no tracks | the last edit was undone (here the import, so the project is also empty) |
| Transport > Scrubbing > Scrub Ruler |  | ● | ● | ● | ● | ● | ● | ● | ● | ● | ● | ● | always available; checked in every captured state; default: off |
| Transport > Cursor to > Selection Start |  | ● | ○ | ● | ● | ● | ● | ● | ● | ● | ● | ● | available in the base state; unavailable when: the project has no tracks |
| Transport > Cursor to > Selection End |  | ● | ○ | ● | ● | ● | ● | ● | ● | ● | ● | ● | available in the base state; unavailable when: the project has no tracks |
| Transport > Cursor to > Track Start | `J` | ● | ○ | ● | ● | ● | ● | ● | ● | ○ | ● | ● | available in the base state; unavailable when: the project has no tracks | the last edit was undone (here the import, so the project is also empty) |
| Transport > Cursor to > Track End | `K` | ● | ○ | ● | ● | ● | ● | ● | ● | ○ | ● | ● | available in the base state; unavailable when: the project has no tracks | the last edit was undone (here the import, so the project is also empty) |
| Transport > Cursor to > Previous Clip Boundary |  | ● | ○ | ● | ● | ● | ● | ● | ● | ○ | ● | ● | available in the base state; unavailable when: the project has no tracks | the last edit was undone (here the import, so the project is also empty) |
| Transport > Cursor to > Next Clip Boundary |  | ● | ○ | ● | ● | ● | ● | ● | ● | ○ | ● | ● | available in the base state; unavailable when: the project has no tracks | the last edit was undone (here the import, so the project is also empty) |
| Transport > Cursor to > Project Start | `Home` | ● | ● | ● | ● | ● | ● | ● | ● | ● | ○ | ● | available in the base state; unavailable when: playback is running |
| Transport > Cursor to > Project End | `End` | ● | ● | ● | ● | ● | ● | ● | ● | ● | ○ | ● | available in the base state; unavailable when: playback is running |
| Transport > Looping > Enable Looping | `L` | ● | ● | ● | ● | ● | ● | ● | ● | ● | ● | ● | always available |
| Transport > Looping > Clear Loop | `Shift+Alt+L` | ● | ● | ● | ● | ● | ● | ● | ● | ● | ● | ● | always available |
| Transport > Looping > Set Loop to Selection | `Shift+L` | ● | ● | ● | ● | ● | ● | ● | ● | ● | ● | ● | always available |
| Transport > Looping > Set Loop In |  | ● | ● | ● | ● | ● | ● | ● | ● | ● | ● | ● | always available |
| Transport > Looping > Set Loop Out |  | ● | ● | ● | ● | ● | ● | ● | ● | ● | ● | ● | always available |
| Transport > Rescan Audio Devices |  | ● | ● | ● | ● | ● | ● | ● | ● | ● | ○ | ● | available in the base state; unavailable when: playback is running |
| Transport > Transport Options > Set sound activation level... |  | ● | ● | ● | ● | ● | ● | ● | ● | ● | ○ | ● | available in the base state; unavailable when: playback is running |
| Transport > Transport Options > Enable sound activated recording |  | ● | ● | ● | ● | ● | ● | ● | ● | ● | ○ | ● | available in the base state; unavailable when: playback is running |
| Transport > Transport Options > Continuous scrolling |  | ● | ● | ● | ● | ● | ● | ● | ● | ● | ● | ● | always available ⚠ availability differs from its 4 menu siblings; check before treating as a rule |
| Transport > Transport Options > Hear other tracks during recording |  | ● | ● | ● | ● | ● | ● | ● | ● | ● | ○ | ● | available in the base state; unavailable when: playback is running; checked in every captured state; default: on |
| Transport > Transport Options > Enable audible input monitoring |  | ● | ● | ● | ● | ● | ● | ● | ● | ● | ○ | ● | available in the base state; unavailable when: playback is running |
| Tracks > Add New > Mono Track |  | ● | ● | ● | ● | ● | ● | ● | ● | ● | ○ | ● | available in the base state; unavailable when: playback is running |
| Tracks > Add New > Stereo Track |  | ● | ● | ● | ● | ● | ● | ● | ● | ● | ○ | ● | available in the base state; unavailable when: playback is running |
| Tracks > Add New > Label Track |  | ● | ● | ● | ● | ● | ● | ● | ● | ● | ○ | ● | available in the base state; unavailable when: playback is running |
| Tracks > Add New > Time Track |  | ● | ● | ● | ● | ● | ○ | ● | ● | ● | ○ | ● | available in the base state; unavailable when: a time track exists | playback is running ⚠ availability differs from its 3 menu siblings; check before treating as a rule |
| Tracks > Mix > Mix Stereo Down to Mono |  | ○ | ○ | ○ | ○ | ○ | ○ | ○ | ● | ○ | ○ | ○ | requires: a second, stereo track exists and all tracks are selected |
| Tracks > Mix > Mix and Render |  | ● | ○ | ● | ● | ● | ● | ● | ● | ○ | ○ | ● | available in the base state; unavailable when: the project has no tracks | the last edit was undone (here the import, so the project is also empty) | playback is running |
| Tracks > Mix > Mix and Render to New Track |  | ● | ○ | ● | ● | ● | ● | ● | ● | ○ | ○ | ● | available in the base state; unavailable when: the project has no tracks | the last edit was undone (here the import, so the project is also empty) | playback is running |
| Tracks > Resample... |  | ● | ○ | ● | ● | ● | ● | ● | ● | ○ | ○ | ● | available in the base state; unavailable when: the project has no tracks | the last edit was undone (here the import, so the project is also empty) | playback is running |
| Tracks > Remove Tracks |  | ● | ○ | ● | ● | ● | ● | ● | ● | ○ | ○ | ● | available in the base state; unavailable when: the project has no tracks | the last edit was undone (here the import, so the project is also empty) | playback is running |
| Tracks > Mute/Unmute > Mute All Tracks | `Ctrl+U` | ● | ○ | ● | ● | ● | ● | ● | ● | ○ | ● | ● | available in the base state; unavailable when: the project has no tracks | the last edit was undone (here the import, so the project is also empty) |
| Tracks > Mute/Unmute > Unmute All Tracks | `Ctrl+Shift+U` | ● | ○ | ● | ● | ● | ● | ● | ● | ○ | ● | ● | available in the base state; unavailable when: the project has no tracks | the last edit was undone (here the import, so the project is also empty) |
| Tracks > Mute/Unmute > Mute Tracks | `Ctrl+Alt+U` | ● | ○ | ● | ● | ● | ● | ● | ● | ○ | ● | ● | available in the base state; unavailable when: the project has no tracks | the last edit was undone (here the import, so the project is also empty) |
| Tracks > Mute/Unmute > Unmute Tracks | `Ctrl+Alt+Shift+U` | ● | ○ | ● | ● | ● | ● | ● | ● | ○ | ● | ● | available in the base state; unavailable when: the project has no tracks | the last edit was undone (here the import, so the project is also empty) |
| Tracks > Pan > Left |  | ● | ○ | ● | ● | ● | ● | ● | ● | ○ | ● | ● | available in the base state; unavailable when: the project has no tracks | the last edit was undone (here the import, so the project is also empty) |
| Tracks > Pan > Right |  | ● | ○ | ● | ● | ● | ● | ● | ● | ○ | ● | ● | available in the base state; unavailable when: the project has no tracks | the last edit was undone (here the import, so the project is also empty) |
| Tracks > Pan > Center |  | ● | ○ | ● | ● | ● | ● | ● | ● | ○ | ● | ● | available in the base state; unavailable when: the project has no tracks | the last edit was undone (here the import, so the project is also empty) |
| Tracks > Align Tracks > Align End to End |  | ● | ○ | ● | ● | ● | ● | ● | ● | ○ | ○ | ● | available in the base state; unavailable when: the project has no tracks | the last edit was undone (here the import, so the project is also empty) | playback is running |
| Tracks > Align Tracks > Align Together |  | ● | ● | ● | ● | ● | ● | ● | ● | ● | ● | ● | always available |
| Tracks > Align Tracks > Start to Zero |  | ● | ○ | ● | ● | ● | ● | ● | ● | ○ | ○ | ● | available in the base state; unavailable when: the project has no tracks | the last edit was undone (here the import, so the project is also empty) | playback is running |
| Tracks > Align Tracks > Start to Cursor/Selection Start |  | ● | ○ | ● | ● | ● | ● | ● | ● | ○ | ○ | ● | available in the base state; unavailable when: the project has no tracks | the last edit was undone (here the import, so the project is also empty) | playback is running |
| Tracks > Align Tracks > Start to Selection End |  | ● | ○ | ● | ● | ● | ● | ● | ● | ○ | ○ | ● | available in the base state; unavailable when: the project has no tracks | the last edit was undone (here the import, so the project is also empty) | playback is running |
| Tracks > Align Tracks > End to Cursor/Selection Start |  | ● | ○ | ● | ● | ● | ● | ● | ● | ○ | ○ | ● | available in the base state; unavailable when: the project has no tracks | the last edit was undone (here the import, so the project is also empty) | playback is running |
| Tracks > Align Tracks > End to Selection End |  | ● | ● | ● | ● | ● | ● | ● | ● | ● | ● | ● | always available |
| Tracks > Align Tracks > Move Selection with Tracks |  | ● | ● | ● | ● | ● | ● | ● | ● | ● | ● | ● | always available |
| Tracks > Sort Tracks > By Start Time |  | ● | ○ | ● | ● | ● | ● | ● | ● | ○ | ● | ● | available in the base state; unavailable when: the project has no tracks | the last edit was undone (here the import, so the project is also empty) |
| Tracks > Sort Tracks > By Name |  | ● | ○ | ● | ● | ● | ● | ● | ● | ○ | ● | ● | available in the base state; unavailable when: the project has no tracks | the last edit was undone (here the import, so the project is also empty) |
| Tracks > Keep tracks synchronized (Sync-Lock) |  | ● | ● | ● | ● | ● | ● | ● | ● | ● | ● | ● | always available |
| Generate > Plugin Manager |  | ● | ● | ● | ● | ● | ● | ● | ● | ● | ○ | ● | available in the base state; unavailable when: playback is running |
| Generate > Chirp... |  | ● | ● | ● | ● | ● | ● | ● | ● | ● | ○ | ● | available in the base state; unavailable when: playback is running |
| Generate > DTMF Tones... |  | ● | ● | ● | ● | ● | ● | ● | ● | ● | ○ | ● | available in the base state; unavailable when: playback is running |
| Generate > Noise... |  | ● | ● | ● | ● | ● | ● | ● | ● | ● | ○ | ● | available in the base state; unavailable when: playback is running |
| Generate > Pluck... |  | ● | ● | ● | ● | ● | ● | ● | ● | ● | ○ | ● | available in the base state; unavailable when: playback is running |
| Generate > Rhythm Track... |  | ● | ● | ● | ● | ● | ● | ● | ● | ● | ○ | ● | available in the base state; unavailable when: playback is running |
| Generate > Risset Drum... |  | ● | ● | ● | ● | ● | ● | ● | ● | ● | ○ | ● | available in the base state; unavailable when: playback is running |
| Generate > Silence... |  | ● | ● | ● | ● | ● | ● | ● | ● | ● | ○ | ● | available in the base state; unavailable when: playback is running |
| Generate > Tone... |  | ● | ● | ● | ● | ● | ● | ● | ● | ● | ○ | ● | available in the base state; unavailable when: playback is running |
| Effect > Plugin Manager |  | ● | ● | ● | ● | ● | ● | ● | ● | ● | ○ | ● | available in the base state; unavailable when: playback is running |
| Effect > Add Realtime Effects | `E` | ● | ○ | ● | ● | ● | ● | ● | ● | ○ | ● | ● | available in the base state; unavailable when: the project has no tracks | the last edit was undone (here the import, so the project is also empty) |
| Effect > Get more effects... |  | ● | ● | ● | ● | ● | ● | ● | ● | ● | ● | ● | always available |
| Effect > Get AI effects... |  | ● | ● | ● | ● | ● | ● | ● | ● | ● | ● | ● | always available |
| Effect > Repeat Last Effect | `Ctrl+R` | ○ | ○ | ○ | ○ | ○ | ○ | ○ | ○ | ○ | ○ | ○ | disabled in every captured state (needs a condition not captured) |
| Effect > Volume and Compression > Amplify... |  | ● | ○ | ● | ● | ● | ● | ● | ● | ○ | ○ | ● | available in the base state; unavailable when: the project has no tracks | the last edit was undone (here the import, so the project is also empty) | playback is running |
| Effect > Volume and Compression > Auto Duck... |  | ● | ○ | ● | ● | ● | ● | ● | ● | ○ | ○ | ● | available in the base state; unavailable when: the project has no tracks | the last edit was undone (here the import, so the project is also empty) | playback is running |
| Effect > Volume and Compression > Compressor... |  | ● | ○ | ● | ● | ● | ● | ● | ● | ○ | ○ | ● | available in the base state; unavailable when: the project has no tracks | the last edit was undone (here the import, so the project is also empty) | playback is running |
| Effect > Volume and Compression > Limiter... |  | ● | ○ | ● | ● | ● | ● | ● | ● | ○ | ○ | ● | available in the base state; unavailable when: the project has no tracks | the last edit was undone (here the import, so the project is also empty) | playback is running |
| Effect > Volume and Compression > Loudness Normalization... |  | ● | ○ | ● | ● | ● | ● | ● | ● | ○ | ○ | ● | available in the base state; unavailable when: the project has no tracks | the last edit was undone (here the import, so the project is also empty) | playback is running |
| Effect > Volume and Compression > Normalize... |  | ● | ○ | ● | ● | ● | ● | ● | ● | ○ | ○ | ● | available in the base state; unavailable when: the project has no tracks | the last edit was undone (here the import, so the project is also empty) | playback is running |
| Effect > Fading > Adjustable Fade... |  | ● | ○ | ● | ● | ● | ● | ● | ● | ○ | ○ | ● | available in the base state; unavailable when: the project has no tracks | the last edit was undone (here the import, so the project is also empty) | playback is running |
| Effect > Fading > Crossfade Clips |  | ● | ○ | ● | ● | ● | ● | ● | ● | ○ | ○ | ● | available in the base state; unavailable when: the project has no tracks | the last edit was undone (here the import, so the project is also empty) | playback is running |
| Effect > Fading > Crossfade Tracks... |  | ● | ○ | ● | ● | ● | ● | ● | ● | ○ | ○ | ● | available in the base state; unavailable when: the project has no tracks | the last edit was undone (here the import, so the project is also empty) | playback is running |
| Effect > Fading > Fade In |  | ● | ○ | ● | ● | ● | ● | ● | ● | ○ | ○ | ● | available in the base state; unavailable when: the project has no tracks | the last edit was undone (here the import, so the project is also empty) | playback is running |
| Effect > Fading > Fade Out |  | ● | ○ | ● | ● | ● | ● | ● | ● | ○ | ○ | ● | available in the base state; unavailable when: the project has no tracks | the last edit was undone (here the import, so the project is also empty) | playback is running |
| Effect > Fading > Studio Fade Out |  | ● | ○ | ● | ● | ● | ● | ● | ● | ○ | ○ | ● | available in the base state; unavailable when: the project has no tracks | the last edit was undone (here the import, so the project is also empty) | playback is running |
| Effect > Pitch and Tempo > Change Pitch... |  | ● | ○ | ● | ● | ● | ● | ● | ● | ○ | ○ | ● | available in the base state; unavailable when: the project has no tracks | the last edit was undone (here the import, so the project is also empty) | playback is running |
| Effect > Pitch and Tempo > Change Speed and Pitch... |  | ● | ○ | ● | ● | ● | ● | ● | ● | ○ | ○ | ● | available in the base state; unavailable when: the project has no tracks | the last edit was undone (here the import, so the project is also empty) | playback is running |
| Effect > Pitch and Tempo > Change Tempo... |  | ● | ○ | ● | ● | ● | ● | ● | ● | ○ | ○ | ● | available in the base state; unavailable when: the project has no tracks | the last edit was undone (here the import, so the project is also empty) | playback is running |
| Effect > Pitch and Tempo > Paulstretch... |  | ● | ○ | ● | ● | ● | ● | ● | ● | ○ | ○ | ● | available in the base state; unavailable when: the project has no tracks | the last edit was undone (here the import, so the project is also empty) | playback is running |
| Effect > Pitch and Tempo > Sliding Stretch... |  | ● | ○ | ● | ● | ● | ● | ● | ● | ○ | ○ | ● | available in the base state; unavailable when: the project has no tracks | the last edit was undone (here the import, so the project is also empty) | playback is running |
| Effect > EQ and Filters > Bass and Treble... |  | ● | ○ | ● | ● | ● | ● | ● | ● | ○ | ○ | ● | available in the base state; unavailable when: the project has no tracks | the last edit was undone (here the import, so the project is also empty) | playback is running |
| Effect > EQ and Filters > Filter Curve EQ... |  | ● | ○ | ● | ● | ● | ● | ● | ● | ○ | ○ | ● | available in the base state; unavailable when: the project has no tracks | the last edit was undone (here the import, so the project is also empty) | playback is running |
| Effect > EQ and Filters > Graphic EQ... |  | ● | ○ | ● | ● | ● | ● | ● | ● | ○ | ○ | ● | available in the base state; unavailable when: the project has no tracks | the last edit was undone (here the import, so the project is also empty) | playback is running |
| Effect > EQ and Filters > High-Pass Filter... |  | ● | ○ | ● | ● | ● | ● | ● | ● | ○ | ○ | ● | available in the base state; unavailable when: the project has no tracks | the last edit was undone (here the import, so the project is also empty) | playback is running |
| Effect > EQ and Filters > Low-Pass Filter... |  | ● | ○ | ● | ● | ● | ● | ● | ● | ○ | ○ | ● | available in the base state; unavailable when: the project has no tracks | the last edit was undone (here the import, so the project is also empty) | playback is running |
| Effect > EQ and Filters > Notch Filter... |  | ● | ○ | ● | ● | ● | ● | ● | ● | ○ | ○ | ● | available in the base state; unavailable when: the project has no tracks | the last edit was undone (here the import, so the project is also empty) | playback is running |
| Effect > EQ and Filters > Shelf Filter... |  | ● | ○ | ● | ● | ● | ● | ● | ● | ○ | ○ | ● | available in the base state; unavailable when: the project has no tracks | the last edit was undone (here the import, so the project is also empty) | playback is running |
| Effect > Noise Removal and Repair > Click Removal... |  | ● | ○ | ● | ● | ● | ● | ● | ● | ○ | ○ | ● | available in the base state; unavailable when: the project has no tracks | the last edit was undone (here the import, so the project is also empty) | playback is running |
| Effect > Noise Removal and Repair > Clip Fix... |  | ● | ○ | ● | ● | ● | ● | ● | ● | ○ | ○ | ● | available in the base state; unavailable when: the project has no tracks | the last edit was undone (here the import, so the project is also empty) | playback is running |
| Effect > Noise Removal and Repair > Noise Gate... |  | ● | ○ | ● | ● | ● | ● | ● | ● | ○ | ○ | ● | available in the base state; unavailable when: the project has no tracks | the last edit was undone (here the import, so the project is also empty) | playback is running |
| Effect > Noise Removal and Repair > Noise Reduction... |  | ● | ○ | ● | ● | ● | ● | ● | ● | ○ | ○ | ● | available in the base state; unavailable when: the project has no tracks | the last edit was undone (here the import, so the project is also empty) | playback is running |
| Effect > Noise Removal and Repair > Repair |  | ● | ○ | ● | ● | ● | ● | ● | ● | ○ | ○ | ● | available in the base state; unavailable when: the project has no tracks | the last edit was undone (here the import, so the project is also empty) | playback is running |
| Effect > Delay and Reverb > Delay... |  | ● | ○ | ● | ● | ● | ● | ● | ● | ○ | ○ | ● | available in the base state; unavailable when: the project has no tracks | the last edit was undone (here the import, so the project is also empty) | playback is running |
| Effect > Delay and Reverb > Echo... |  | ● | ○ | ● | ● | ● | ● | ● | ● | ○ | ○ | ● | available in the base state; unavailable when: the project has no tracks | the last edit was undone (here the import, so the project is also empty) | playback is running |
| Effect > Delay and Reverb > Reverb... |  | ● | ○ | ● | ● | ● | ● | ● | ● | ○ | ○ | ● | available in the base state; unavailable when: the project has no tracks | the last edit was undone (here the import, so the project is also empty) | playback is running |
| Effect > Distortion and Modulation > Distortion... |  | ● | ○ | ● | ● | ● | ● | ● | ● | ○ | ○ | ● | available in the base state; unavailable when: the project has no tracks | the last edit was undone (here the import, so the project is also empty) | playback is running |
| Effect > Distortion and Modulation > Phaser... |  | ● | ○ | ● | ● | ● | ● | ● | ● | ○ | ○ | ● | available in the base state; unavailable when: the project has no tracks | the last edit was undone (here the import, so the project is also empty) | playback is running |
| Effect > Distortion and Modulation > Tremolo... |  | ● | ○ | ● | ● | ● | ● | ● | ● | ○ | ○ | ● | available in the base state; unavailable when: the project has no tracks | the last edit was undone (here the import, so the project is also empty) | playback is running |
| Effect > Distortion and Modulation > Vocoder... |  | ● | ○ | ● | ● | ● | ● | ● | ● | ○ | ○ | ● | available in the base state; unavailable when: the project has no tracks | the last edit was undone (here the import, so the project is also empty) | playback is running |
| Effect > Distortion and Modulation > Wahwah... |  | ● | ○ | ● | ● | ● | ● | ● | ● | ○ | ○ | ● | available in the base state; unavailable when: the project has no tracks | the last edit was undone (here the import, so the project is also empty) | playback is running |
| Effect > Special > Invert |  | ● | ○ | ● | ● | ● | ● | ● | ● | ○ | ○ | ● | available in the base state; unavailable when: the project has no tracks | the last edit was undone (here the import, so the project is also empty) | playback is running |
| Effect > Special > Repeat... |  | ● | ○ | ● | ● | ● | ● | ● | ● | ○ | ○ | ● | available in the base state; unavailable when: the project has no tracks | the last edit was undone (here the import, so the project is also empty) | playback is running |
| Effect > Special > Reverse |  | ● | ○ | ● | ● | ● | ● | ● | ● | ○ | ○ | ● | available in the base state; unavailable when: the project has no tracks | the last edit was undone (here the import, so the project is also empty) | playback is running |
| Effect > Special > Truncate Silence... |  | ● | ○ | ● | ● | ● | ● | ● | ● | ○ | ○ | ● | available in the base state; unavailable when: the project has no tracks | the last edit was undone (here the import, so the project is also empty) | playback is running |
| Effect > Spectral Tools > Spectral Delete |  | ● | ○ | ● | ● | ● | ● | ● | ● | ○ | ○ | ● | available in the base state; unavailable when: the project has no tracks | the last edit was undone (here the import, so the project is also empty) | playback is running |
| Effect > Spectral Tools > Spectral Edit Multi Tool |  | ● | ○ | ● | ● | ● | ● | ● | ● | ○ | ○ | ● | available in the base state; unavailable when: the project has no tracks | the last edit was undone (here the import, so the project is also empty) | playback is running |
| Effect > Spectral Tools > Spectral Edit Parametric EQ... |  | ● | ○ | ● | ● | ● | ● | ● | ● | ○ | ○ | ● | available in the base state; unavailable when: the project has no tracks | the last edit was undone (here the import, so the project is also empty) | playback is running |
| Effect > Spectral Tools > Spectral Edit Shelves... |  | ● | ○ | ● | ● | ● | ● | ● | ● | ○ | ○ | ● | available in the base state; unavailable when: the project has no tracks | the last edit was undone (here the import, so the project is also empty) | playback is running |
| Effect > Legacy > Classic Filters... |  | ● | ○ | ● | ● | ● | ● | ● | ● | ○ | ○ | ● | available in the base state; unavailable when: the project has no tracks | the last edit was undone (here the import, so the project is also empty) | playback is running |
| Effect > Legacy > Legacy Compressor... |  | ● | ○ | ● | ● | ● | ● | ● | ● | ○ | ○ | ● | available in the base state; unavailable when: the project has no tracks | the last edit was undone (here the import, so the project is also empty) | playback is running |
| Effect > Legacy > Legacy Limiter... |  | ● | ○ | ● | ● | ● | ● | ● | ● | ○ | ○ | ● | available in the base state; unavailable when: the project has no tracks | the last edit was undone (here the import, so the project is also empty) | playback is running |
| Analyze > Plugin Manager |  | ● | ● | ● | ● | ● | ● | ● | ● | ● | ○ | ● | available in the base state; unavailable when: playback is running ⚠ availability differs from its 6 menu siblings; check before treating as a rule |
| Analyze > Contrast... |  | ● | ○ | ● | ● | ● | ● | ● | ● | ○ | ○ | ● | available in the base state; unavailable when: the project has no tracks | the last edit was undone (here the import, so the project is also empty) | playback is running |
| Analyze > Plot Spectrum... |  | ● | ○ | ● | ● | ● | ● | ● | ● | ○ | ○ | ● | available in the base state; unavailable when: the project has no tracks | the last edit was undone (here the import, so the project is also empty) | playback is running |
| Analyze > Beat Finder... |  | ● | ○ | ● | ● | ● | ● | ● | ● | ○ | ○ | ● | available in the base state; unavailable when: the project has no tracks | the last edit was undone (here the import, so the project is also empty) | playback is running |
| Analyze > Find Clipping... |  | ● | ○ | ● | ● | ● | ● | ● | ● | ○ | ○ | ● | available in the base state; unavailable when: the project has no tracks | the last edit was undone (here the import, so the project is also empty) | playback is running |
| Analyze > Label Sounds... |  | ● | ○ | ● | ● | ● | ● | ● | ● | ○ | ○ | ● | available in the base state; unavailable when: the project has no tracks | the last edit was undone (here the import, so the project is also empty) | playback is running |
| Analyze > Measure RMS |  | ● | ○ | ● | ● | ● | ● | ● | ● | ○ | ○ | ● | available in the base state; unavailable when: the project has no tracks | the last edit was undone (here the import, so the project is also empty) | playback is running |
| Tools > Plugin Manager |  | ● | ● | ● | ● | ● | ● | ● | ● | ● | ○ | ● | available in the base state; unavailable when: playback is running |
| Tools > Macro Manager |  | ● | ● | ● | ● | ● | ● | ● | ● | ● | ○ | ● | available in the base state; unavailable when: playback is running |
| Tools > Apply Macro > Palette... |  | ● | ● | ● | ● | ● | ● | ● | ● | ● | ○ | ● | available in the base state; unavailable when: playback is running |
| Tools > Reset Configuration |  | ● | ● | ● | ● | ● | ● | ● | ● | ● | ○ | ● | available in the base state; unavailable when: playback is running |
| Tools > Run Benchmark... |  | ● | ● | ● | ● | ● | ● | ● | ● | ● | ○ | ● | available in the base state; unavailable when: playback is running |
| Tools > Nyquist Plugin Installer... |  | ● | ● | ● | ● | ● | ● | ● | ● | ● | ○ | ● | available in the base state; unavailable when: playback is running |
| Tools > Nyquist Prompt... |  | ● | ● | ● | ● | ● | ● | ● | ● | ● | ○ | ● | available in the base state; unavailable when: playback is running |
| Tools > Regular Interval Labels... |  | ● | ● | ● | ● | ● | ● | ● | ● | ● | ○ | ● | available in the base state; unavailable when: playback is running |
| Tools > Sample Data Export... |  | ● | ● | ● | ● | ● | ● | ● | ● | ● | ○ | ● | available in the base state; unavailable when: playback is running |
| Tools > Sample Data Import... |  | ● | ● | ● | ● | ● | ● | ● | ● | ● | ○ | ● | available in the base state; unavailable when: playback is running |
| Extra > Transport > Play Once |  | ● | ○ | ● | ● | ● | ● | ● | ● | ○ | ○ | ● | available in the base state; unavailable when: the project has no tracks | the last edit was undone (here the import, so the project is also empty) | playback is running ⚠ availability differs from its 11 menu siblings; check before treating as a rule |
| Extra > Transport > Stop |  | ○ | ○ | ○ | ○ | ○ | ○ | ○ | ○ | ○ | ● | ○ | requires: playback is running ⚠ availability differs from its 11 menu siblings; check before treating as a rule |
| Extra > Transport > Play One Second |  | ● | ● | ● | ● | ● | ● | ● | ● | ● | ● | ● | always available |
| Extra > Transport > Play to Selection | `B` | ● | ● | ● | ● | ● | ● | ● | ● | ● | ● | ● | always available |
| Extra > Transport > Play Before Selection Start |  | ● | ● | ● | ● | ● | ● | ● | ● | ● | ● | ● | always available |
| Extra > Transport > Play After Selection Start |  | ● | ● | ● | ● | ● | ● | ● | ● | ● | ● | ● | always available |
| Extra > Transport > Play Before Selection End |  | ● | ● | ● | ● | ● | ● | ● | ● | ● | ● | ● | always available |
| Extra > Transport > Play After Selection End |  | ● | ● | ● | ● | ● | ● | ● | ● | ● | ● | ● | always available |
| Extra > Transport > Play Before and After Selection Start |  | ● | ● | ● | ● | ● | ● | ● | ● | ● | ● | ● | always available |
| Extra > Transport > Play Before and After Selection End |  | ● | ● | ● | ● | ● | ● | ● | ● | ● | ● | ● | always available |
| Extra > Transport > Play Cut Preview | `C` | ● | ● | ● | ● | ● | ● | ● | ● | ● | ● | ● | always available |
| Extra > Transport > Scrub Backwards | `U` | ● | ● | ● | ● | ● | ● | ● | ● | ● | ● | ● | always available |
| Extra > Transport > Scrub Forwards | `I` | ● | ● | ● | ● | ● | ● | ● | ● | ● | ● | ● | always available |
| Extra > Tools > Selection Tool | `F1` | ● | ● | ● | ● | ● | ● | ● | ● | ● | ● | ● | always available |
| Extra > Tools > Envelope Tool | `F2` | ● | ● | ● | ● | ● | ● | ● | ● | ● | ● | ● | always available |
| Extra > Tools > Draw Tool | `F3` | ● | ● | ● | ● | ● | ● | ● | ● | ● | ● | ● | always available |
| Extra > Tools > Multi Tool | `F6` | ● | ● | ● | ● | ● | ● | ● | ● | ● | ● | ● | always available |
| Extra > Tools > Previous Tool |  | ● | ● | ● | ● | ● | ● | ● | ● | ● | ● | ● | always available |
| Extra > Tools > Next Tool |  | ● | ● | ● | ● | ● | ● | ● | ● | ● | ● | ● | always available |
| Extra > Mixer > Adjust Playback Volume... |  | ● | ● | ● | ● | ● | ● | ● | ● | ● | ● | ● | always available |
| Extra > Mixer > Increase Playback Volume |  | ● | ● | ● | ● | ● | ● | ● | ● | ● | ● | ● | always available |
| Extra > Mixer > Decrease Playback Volume |  | ● | ● | ● | ● | ● | ● | ● | ● | ● | ● | ● | always available |
| Extra > Mixer > Adjust Recording Volume... |  | ● | ● | ● | ● | ● | ● | ● | ● | ● | ● | ● | always available |
| Extra > Mixer > Increase Recording Volume |  | ● | ● | ● | ● | ● | ● | ● | ● | ● | ● | ● | always available |
| Extra > Mixer > Decrease Recording Volume |  | ● | ● | ● | ● | ● | ● | ● | ● | ● | ● | ● | always available |
| Extra > Edit > Delete Key | ` Backspace` | ● | ○ | ● | ● | ● | ● | ● | ● | ○ | ○ | ● | available in the base state; unavailable when: the project has no tracks | the last edit was undone (here the import, so the project is also empty) | playback is running |
| Extra > Edit > Delete Key2 | ` Delete` | ● | ○ | ● | ● | ● | ● | ● | ● | ○ | ○ | ● | available in the base state; unavailable when: the project has no tracks | the last edit was undone (here the import, so the project is also empty) | playback is running |
| Extra > Edit > Time Shift Left |  | ● | ○ | ● | ● | ● | ● | ● | ● | ○ | ● | ● | available in the base state; unavailable when: the project has no tracks | the last edit was undone (here the import, so the project is also empty) ⚠ availability differs from its 2 menu siblings; check before treating as a rule |
| Extra > Edit > Time Shift Right |  | ● | ○ | ● | ● | ● | ● | ● | ● | ○ | ● | ● | available in the base state; unavailable when: the project has no tracks | the last edit was undone (here the import, so the project is also empty) ⚠ availability differs from its 2 menu siblings; check before treating as a rule |
| Extra > Play-at-Speed > Play-at-Speed Once |  | ● | ● | ● | ● | ● | ● | ● | ● | ● | ● | ● | always available |
| Extra > Play-at-Speed > Play Cut Preview-at-Speed |  | ● | ● | ● | ● | ● | ● | ● | ● | ● | ● | ● | always available |
| Extra > Play-at-Speed > Play-at-Speed |  | ● | ● | ● | ● | ● | ● | ● | ● | ● | ● | ● | always available |
| Extra > Play-at-Speed > Decrease Playback Speed |  | ● | ● | ● | ● | ● | ● | ● | ● | ● | ● | ● | always available |
| Extra > Play-at-Speed > Increase Playback Speed |  | ● | ● | ● | ● | ● | ● | ● | ● | ● | ● | ● | always available |
| Extra > Play-at-Speed > Adjust Playback Speed... |  | ● | ● | ● | ● | ● | ● | ● | ● | ● | ● | ● | always available |
| Extra > Seek > Short Seek Left During Playback | ` Left` | ○ | ○ | ○ | ○ | ○ | ○ | ○ | ○ | ○ | ● | ○ | requires: playback is running |
| Extra > Seek > Short Seek Right During Playback | ` Right` | ○ | ○ | ○ | ○ | ○ | ○ | ○ | ○ | ○ | ● | ○ | requires: playback is running |
| Extra > Seek > Long Seek Left During Playback | `Shift+Left` | ○ | ○ | ○ | ○ | ○ | ○ | ○ | ○ | ○ | ● | ○ | requires: playback is running |
| Extra > Seek > Long Seek Right During Playback | `Shift+Right` | ○ | ○ | ○ | ○ | ○ | ○ | ○ | ○ | ○ | ● | ○ | requires: playback is running |
| Extra > Device > Change Recording Device... |  | ● | ● | ● | ● | ● | ● | ● | ● | ● | ○ | ● | available in the base state; unavailable when: playback is running |
| Extra > Device > Change Playback Device... |  | ● | ● | ● | ● | ● | ● | ● | ● | ● | ○ | ● | available in the base state; unavailable when: playback is running |
| Extra > Device > Change Audio Host... |  | ● | ● | ● | ● | ● | ● | ● | ● | ● | ○ | ● | available in the base state; unavailable when: playback is running |
| Extra > Device > Change Recording Channels... |  | ● | ● | ● | ● | ● | ● | ● | ● | ● | ○ | ● | available in the base state; unavailable when: playback is running |
| Extra > Selection > Snap-To Off |  | ● | ● | ● | ● | ● | ● | ● | ● | ● | ● | ● | always available |
| Extra > Selection > Snap-To Nearest |  | ● | ● | ● | ● | ● | ● | ● | ● | ● | ● | ● | always available |
| Extra > Selection > Snap-To Prior |  | ● | ● | ● | ● | ● | ● | ● | ● | ● | ● | ● | always available |
| Extra > Selection > Selection to Start | `Shift+Home` | ● | ● | ● | ● | ● | ● | ● | ● | ● | ● | ● | always available |
| Extra > Selection > Selection to End | `Shift+End` | ● | ● | ● | ● | ● | ● | ● | ● | ● | ● | ● | always available |
| Extra > Selection > Selection Extend Left | `Shift+Left` | ● | ○ | ● | ● | ● | ● | ● | ● | ○ | ● | ● | available in the base state; unavailable when: the project has no tracks | the last edit was undone (here the import, so the project is also empty) |
| Extra > Selection > Selection Extend Right | `Shift+Right` | ● | ○ | ● | ● | ● | ● | ● | ● | ○ | ● | ● | available in the base state; unavailable when: the project has no tracks | the last edit was undone (here the import, so the project is also empty) |
| Extra > Selection > Set (or Extend) Left Selection |  | ● | ○ | ● | ● | ● | ● | ● | ● | ○ | ● | ● | available in the base state; unavailable when: the project has no tracks | the last edit was undone (here the import, so the project is also empty) |
| Extra > Selection > Set (or Extend) Right Selection |  | ● | ○ | ● | ● | ● | ● | ● | ● | ○ | ● | ● | available in the base state; unavailable when: the project has no tracks | the last edit was undone (here the import, so the project is also empty) |
| Extra > Selection > Selection Contract Left | `Ctrl+Shift+Right` | ● | ○ | ● | ● | ● | ● | ● | ● | ○ | ● | ● | available in the base state; unavailable when: the project has no tracks | the last edit was undone (here the import, so the project is also empty) |
| Extra > Selection > Selection Contract Right | `Ctrl+Shift+Left` | ● | ○ | ● | ● | ● | ● | ● | ● | ○ | ● | ● | available in the base state; unavailable when: the project has no tracks | the last edit was undone (here the import, so the project is also empty) |
| Extra > Selection > Move to Previous Label | `Alt+Left` | ● | ● | ● | ● | ● | ● | ● | ● | ● | ● | ● | always available |
| Extra > Selection > Move to Next Label | `Alt+Right` | ● | ● | ● | ● | ● | ● | ● | ● | ● | ● | ● | always available |
| Extra > Export > Export as MP3 |  | ● | ○ | ● | ● | ● | ● | ● | ● | ○ | ○ | ● | available in the base state; unavailable when: the project has no tracks | the last edit was undone (here the import, so the project is also empty) | playback is running |
| Extra > Export > Export as WAV |  | ● | ○ | ● | ● | ● | ● | ● | ● | ○ | ○ | ● | available in the base state; unavailable when: the project has no tracks | the last edit was undone (here the import, so the project is also empty) | playback is running |
| Extra > Export > Export as OGG |  | ● | ○ | ● | ● | ● | ● | ● | ● | ○ | ○ | ● | available in the base state; unavailable when: the project has no tracks | the last edit was undone (here the import, so the project is also empty) | playback is running |
| Extra > Export > Export as FLAC |  | ● | ○ | ● | ● | ● | ● | ● | ● | ○ | ○ | ● | available in the base state; unavailable when: the project has no tracks | the last edit was undone (here the import, so the project is also empty) | playback is running |
| Extra > Export > Export Selected Audio... |  | ● | ○ | ● | ● | ● | ● | ● | ● | ○ | ○ | ● | available in the base state; unavailable when: the project has no tracks | the last edit was undone (here the import, so the project is also empty) | playback is running |
| Extra > Focus > Move Backward from Toolbars to Tracks | `Ctrl+Shift+F6` | ● | ● | ● | ● | ● | ● | ● | ● | ● | ● | ● | always available ⚠ availability differs from its 8 menu siblings; check before treating as a rule |
| Extra > Focus > Move Forward from Toolbars to Tracks | `Ctrl+F6` | ● | ● | ● | ● | ● | ● | ● | ● | ● | ● | ● | always available ⚠ availability differs from its 8 menu siblings; check before treating as a rule |
| Extra > Focus > Move Focus to Previous Track | ` Up` | ● | ○ | ● | ● | ● | ● | ● | ● | ○ | ● | ● | available in the base state; unavailable when: the project has no tracks | the last edit was undone (here the import, so the project is also empty) |
| Extra > Focus > Move Focus to Next Track | ` Down` | ● | ○ | ● | ● | ● | ● | ● | ● | ○ | ● | ● | available in the base state; unavailable when: the project has no tracks | the last edit was undone (here the import, so the project is also empty) |
| Extra > Focus > Move Focus to First Track |  | ● | ○ | ● | ● | ● | ● | ● | ● | ○ | ● | ● | available in the base state; unavailable when: the project has no tracks | the last edit was undone (here the import, so the project is also empty) |
| Extra > Focus > Move Focus to Last Track |  | ● | ○ | ● | ● | ● | ● | ● | ● | ○ | ● | ● | available in the base state; unavailable when: the project has no tracks | the last edit was undone (here the import, so the project is also empty) |
| Extra > Focus > Move Focus to Previous and Select | `Shift+Up` | ● | ○ | ● | ● | ● | ● | ● | ● | ○ | ● | ● | available in the base state; unavailable when: the project has no tracks | the last edit was undone (here the import, so the project is also empty) |
| Extra > Focus > Move Focus to Next and Select | `Shift+Down` | ● | ○ | ● | ● | ● | ● | ● | ● | ○ | ● | ● | available in the base state; unavailable when: the project has no tracks | the last edit was undone (here the import, so the project is also empty) |
| Extra > Focus > Toggle Focused Track | ` Return` | ● | ○ | ● | ● | ● | ● | ● | ● | ○ | ● | ● | available in the base state; unavailable when: the project has no tracks | the last edit was undone (here the import, so the project is also empty) |
| Extra > Focus > Toggle Focused Track | ` NUMPAD_ENTER` | ● | ○ | ● | ● | ● | ● | ● | ● | ○ | ● | ● | available in the base state; unavailable when: the project has no tracks | the last edit was undone (here the import, so the project is also empty) |
| Extra > Cursor > Cursor Left | ` Left` | ● | ○ | ● | ● | ● | ● | ● | ● | ○ | ● | ● | available in the base state; unavailable when: the project has no tracks | the last edit was undone (here the import, so the project is also empty) |
| Extra > Cursor > Cursor Right | ` Right` | ● | ○ | ● | ● | ● | ● | ● | ● | ○ | ● | ● | available in the base state; unavailable when: the project has no tracks | the last edit was undone (here the import, so the project is also empty) |
| Extra > Cursor > Cursor Short Jump Left | ` ,` | ● | ○ | ● | ● | ● | ● | ● | ● | ○ | ● | ● | available in the base state; unavailable when: the project has no tracks | the last edit was undone (here the import, so the project is also empty) |
| Extra > Cursor > Cursor Short Jump Right | ` .` | ● | ○ | ● | ● | ● | ● | ● | ● | ○ | ● | ● | available in the base state; unavailable when: the project has no tracks | the last edit was undone (here the import, so the project is also empty) |
| Extra > Cursor > Cursor Long Jump Left | `Shift+,` | ● | ○ | ● | ● | ● | ● | ● | ● | ○ | ● | ● | available in the base state; unavailable when: the project has no tracks | the last edit was undone (here the import, so the project is also empty) |
| Extra > Cursor > Cursor Long Jump Right | `Shift+.` | ● | ○ | ● | ● | ● | ● | ● | ● | ○ | ● | ● | available in the base state; unavailable when: the project has no tracks | the last edit was undone (here the import, so the project is also empty) |
| Extra > Track > Change Pan on Focused Track... |  | ● | ○ | ● | ● | ● | ● | ● | ● | ○ | ● | ● | available in the base state; unavailable when: the project has no tracks | the last edit was undone (here the import, so the project is also empty) |
| Extra > Track > Pan Left on Focused Track |  | ● | ○ | ● | ● | ● | ● | ● | ● | ○ | ● | ● | available in the base state; unavailable when: the project has no tracks | the last edit was undone (here the import, so the project is also empty) |
| Extra > Track > Pan Right on Focused Track |  | ● | ○ | ● | ● | ● | ● | ● | ● | ○ | ● | ● | available in the base state; unavailable when: the project has no tracks | the last edit was undone (here the import, so the project is also empty) |
| Extra > Track > Change Gain on Focused Track... | `Shift+G` | ● | ○ | ● | ● | ● | ● | ● | ● | ○ | ● | ● | available in the base state; unavailable when: the project has no tracks | the last edit was undone (here the import, so the project is also empty) |
| Extra > Track > Increase Gain on Focused Track |  | ● | ○ | ● | ● | ● | ● | ● | ● | ○ | ● | ● | available in the base state; unavailable when: the project has no tracks | the last edit was undone (here the import, so the project is also empty) |
| Extra > Track > Decrease Gain on Focused Track |  | ● | ○ | ● | ● | ● | ● | ● | ● | ○ | ● | ● | available in the base state; unavailable when: the project has no tracks | the last edit was undone (here the import, so the project is also empty) |
| Extra > Track > Open Menu on Focused Track... | `Shift+M` | ● | ○ | ● | ● | ● | ● | ● | ● | ○ | ● | ● | available in the base state; unavailable when: the project has no tracks | the last edit was undone (here the import, so the project is also empty) |
| Extra > Track > Mute/Unmute Focused Track | `Shift+U` | ● | ○ | ● | ● | ● | ● | ● | ● | ○ | ● | ● | available in the base state; unavailable when: the project has no tracks | the last edit was undone (here the import, so the project is also empty) |
| Extra > Track > Solo/Unsolo Focused Track | `Shift+S` | ● | ○ | ● | ● | ● | ● | ● | ● | ○ | ● | ● | available in the base state; unavailable when: the project has no tracks | the last edit was undone (here the import, so the project is also empty) |
| Extra > Track > Delete Focused Track |  | ● | ○ | ● | ● | ● | ● | ● | ● | ○ | ○ | ● | available in the base state; unavailable when: the project has no tracks | the last edit was undone (here the import, so the project is also empty) | playback is running |
| Extra > Track > Move Focused Track Up |  | ● | ○ | ● | ● | ● | ● | ● | ● | ○ | ○ | ● | available in the base state; unavailable when: the project has no tracks | the last edit was undone (here the import, so the project is also empty) | playback is running |
| Extra > Track > Move Focused Track Down |  | ● | ○ | ● | ● | ● | ● | ● | ● | ○ | ○ | ● | available in the base state; unavailable when: the project has no tracks | the last edit was undone (here the import, so the project is also empty) | playback is running |
| Extra > Track > Move Focused Track to Top |  | ● | ○ | ● | ● | ● | ● | ● | ● | ○ | ○ | ● | available in the base state; unavailable when: the project has no tracks | the last edit was undone (here the import, so the project is also empty) | playback is running |
| Extra > Track > Move Focused Track to Bottom |  | ● | ○ | ● | ● | ● | ● | ● | ● | ○ | ○ | ● | available in the base state; unavailable when: the project has no tracks | the last edit was undone (here the import, so the project is also empty) | playback is running |
| Extra > Scriptables I > Select Time... |  | ● | ● | ● | ● | ● | ● | ● | ● | ● | ○ | ● | available in the base state; unavailable when: playback is running |
| Extra > Scriptables I > Select Frequencies... |  | ● | ● | ● | ● | ● | ● | ● | ● | ● | ○ | ● | available in the base state; unavailable when: playback is running |
| Extra > Scriptables I > Select Tracks... |  | ● | ● | ● | ● | ● | ● | ● | ● | ● | ○ | ● | available in the base state; unavailable when: playback is running |
| Extra > Scriptables I > Set Track Status... |  | ● | ● | ● | ● | ● | ● | ● | ● | ● | ○ | ● | available in the base state; unavailable when: playback is running |
| Extra > Scriptables I > Set Track Audio... |  | ● | ● | ● | ● | ● | ● | ● | ● | ● | ○ | ● | available in the base state; unavailable when: playback is running |
| Extra > Scriptables I > Set Track Visuals... |  | ● | ● | ● | ● | ● | ● | ● | ● | ● | ○ | ● | available in the base state; unavailable when: playback is running |
| Extra > Scriptables I > Get Preference... |  | ● | ● | ● | ● | ● | ● | ● | ● | ● | ○ | ● | available in the base state; unavailable when: playback is running |
| Extra > Scriptables I > Set Preference... |  | ● | ● | ● | ● | ● | ● | ● | ● | ● | ○ | ● | available in the base state; unavailable when: playback is running |
| Extra > Scriptables I > Set Clip... |  | ● | ● | ● | ● | ● | ● | ● | ● | ● | ○ | ● | available in the base state; unavailable when: playback is running |
| Extra > Scriptables I > Set Envelope... |  | ● | ● | ● | ● | ● | ● | ● | ● | ● | ○ | ● | available in the base state; unavailable when: playback is running |
| Extra > Scriptables I > Set Label... |  | ● | ● | ● | ● | ● | ● | ● | ● | ● | ○ | ● | available in the base state; unavailable when: playback is running |
| Extra > Scriptables I > Set Project... |  | ● | ● | ● | ● | ● | ● | ● | ● | ● | ○ | ● | available in the base state; unavailable when: playback is running |
| Extra > Scriptables II > Select... |  | ● | ● | ● | ● | ● | ● | ● | ● | ● | ○ | ● | available in the base state; unavailable when: playback is running |
| Extra > Scriptables II > Set Track... |  | ● | ● | ● | ● | ● | ● | ● | ● | ● | ○ | ● | available in the base state; unavailable when: playback is running |
| Extra > Scriptables II > Get Info... |  | ● | ● | ● | ● | ● | ● | ● | ● | ● | ○ | ● | available in the base state; unavailable when: playback is running |
| Extra > Scriptables II > Message... |  | ● | ● | ● | ● | ● | ● | ● | ● | ● | ○ | ● | available in the base state; unavailable when: playback is running |
| Extra > Scriptables II > Help... |  | ● | ● | ● | ● | ● | ● | ● | ● | ● | ○ | ● | available in the base state; unavailable when: playback is running |
| Extra > Scriptables II > Import... |  | ● | ● | ● | ● | ● | ● | ● | ● | ● | ○ | ● | available in the base state; unavailable when: playback is running |
| Extra > Scriptables II > Export... |  | ● | ● | ● | ● | ● | ● | ● | ● | ● | ○ | ● | available in the base state; unavailable when: playback is running |
| Extra > Scriptables II > Open Project... |  | ● | ● | ● | ● | ● | ● | ● | ● | ● | ○ | ● | available in the base state; unavailable when: playback is running |
| Extra > Scriptables II > Save Project... |  | ● | ● | ● | ● | ● | ● | ● | ● | ● | ○ | ● | available in the base state; unavailable when: playback is running |
| Extra > Scriptables II > Move Mouse... |  | ● | ● | ● | ● | ● | ● | ● | ● | ● | ○ | ● | available in the base state; unavailable when: playback is running |
| Extra > Scriptables II > Compare Audio... |  | ● | ● | ● | ● | ● | ● | ● | ● | ● | ○ | ● | available in the base state; unavailable when: playback is running |
| Extra > Enable Full Screen | `F11` | ● | ● | ● | ● | ● | ● | ● | ● | ● | ● | ● | always available |
| Help > Quick Help |  | ● | ● | ● | ● | ● | ● | ● | ● | ● | ● | ● | always available |
| Help > Manual |  | ● | ● | ● | ● | ● | ● | ● | ● | ● | ● | ● | always available |
| Help > Audacity Support |  | ● | ● | ● | ● | ● | ● | ● | ● | ● | ● | ● | always available |
| Help > Diagnostics > Audio Device Info... |  | ● | ● | ● | ● | ● | ● | ● | ● | ● | ○ | ● | available in the base state; unavailable when: playback is running |
| Help > Diagnostics > MIDI Device Info... |  | ● | ● | ● | ● | ● | ● | ● | ● | ● | ○ | ● | available in the base state; unavailable when: playback is running |
| Help > Diagnostics > Show Log... |  | ● | ● | ● | ● | ● | ● | ● | ● | ● | ● | ● | always available ⚠ availability differs from its 2 menu siblings; check before treating as a rule |
| Help > Diagnostics > Generate Support Data... |  | ● | ● | ● | ● | ● | ● | ● | ● | ● | ● | ● | always available ⚠ availability differs from its 2 menu siblings; check before treating as a rule |
| Help > Link audio.com account... |  | ● | ● | ● | ● | ● | ● | ● | ● | ● | ● | ● | always available |
| Help > Check for Updates... |  | ● | ● | ● | ● | ● | ● | ● | ● | ● | ● | ● | always available |
| Help > About Audacity |  | ● | ● | ● | ● | ● | ● | ● | ● | ● | ● | ● | always available |

● enabled · ○ disabled. ⚠ marks rows that disagree with their menu siblings.
