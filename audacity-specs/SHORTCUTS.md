# Keyboard shortcuts

113 bound shortcuts, 262 commands that can be bound but have no key. Source: keymap export + menu capture. Captured from a fresh profile (no user configuration), so these are the factory defaults; an earlier capture from the user's own profile was identical.

**Command** is the app's own command name (the same key used in every other output); **Where** is the primary menu path, with other menus that show the same command after it.


## File

| Key | Command | Label | Where |
|---|---|---|---|
| `Ctrl+N` | `New` | New | File > New |
| `Ctrl+O` | `Open` | Open... | File > Open... |
| `Ctrl+S` | `Save` | Save Project | File > Save Project > Save Project |
| `Ctrl+Shift+E` | `Export` | Export Audio... | File > Export Audio... |
| `Ctrl+Shift+I` | `ImportAudio` | Audio... | File > Import > Audio... |
| `Ctrl+W` | `Close` | Close Project | File > Close Project |
| `Ctrl+Q` | `Exit` | Quit Audacity | File > Quit Audacity |

## Edit

| Key | Command | Label | Where |
|---|---|---|---|
| `Ctrl+Z` | `Undo` | Undo New Track | Edit > Undo New Track |
| `Ctrl+Y` | `Redo` | Redo | Edit > Redo |
| `Ctrl+X` | `Cut` | Cut | Edit > Cut |
| `Ctrl+K` | `Delete` | Delete | Edit > Delete |
| `Ctrl+C` | `Copy` | Copy | Edit > Copy |
| `Ctrl+V` | `Paste` | Paste | Edit > Paste |
| `Ctrl+D` | `Duplicate` | Duplicate | Edit > Duplicate |
| `Ctrl+Alt+X` | `SplitCut` | Cut and leave gap | Edit > Remove Special > Cut and leave gap |
| `Ctrl+Alt+K` | `SplitDelete` | Delete and leave gap | Edit > Remove Special > Delete and leave gap |
| `Ctrl+L` | `Silence` | Silence Audio | Edit > Remove Special > Silence Audio |
| `Ctrl+T` | `Trim` | Trim Audio | Edit > Remove Special > Trim Audio |
| `Ctrl+I` | `Split` | Split | Edit > Audio Clips > Split |
| `Ctrl+J` | `Join` | Join | Edit > Audio Clips > Join |
| `Ctrl+Shift+P` | `ChangePitchAndSpeed` | Pitch and Speed... | Edit > Audio Clips > Pitch and Speed... |
| `Alt+Down` | `PitchDown` | Pitch Down | Edit > Audio Clips > Pitch Down |
| `Alt+Up` | `PitchUp` | Pitch Up | Edit > Audio Clips > Pitch Up |
| `Ctrl+F2` | `RenameClip` | Rename Clip... | Edit > Audio Clips > Rename Clip... |
| `Ctrl+B` | `AddLabel` | Add Label at Selection | Edit > Labels > Add Label at Selection |
| `Ctrl+M` | `AddLabelPlaying` | Add Label at Playback Position | Edit > Labels > Add Label at Playback Position |
| `Alt+Shift+X` | `SplitCutLabels` | Cut and leave gap | Edit > Labeled Audio > Cut and leave gap |
| `Alt+Shift+K` | `SplitDeleteLabels` | Delete and leave gap | Edit > Labeled Audio > Delete and leave gap |
| `Alt+Shift+C` | `CopyLabels` | Copy | Edit > Labeled Audio > Copy |
| `Alt+Shift+J` | `DisjoinLabels` | Detach at Silences | Edit > Labeled Audio > Detach at Silences |
| `Ctrl+P` | `Preferences` | Preferences | Edit > Preferences |

## Select

| Key | Command | Label | Where |
|---|---|---|---|
| `Ctrl+A` | `SelectAll` | All | Select > All |
| `Ctrl+Shift+K` | `SelAllTracks` | In All Tracks | Select > Tracks > In All Tracks |
| `Ctrl+Shift+Y` | `SelSyncLockTracks` | In All Sync-Locked Tracks | Select > Tracks > In All Sync-Locked Tracks |
| `[` | `SetLeftSelection` | Left at Playback Position | Select > Region > Left at Playback Position |
| `]` | `SetRightSelection` | Right at Playback Position | Select > Region > Right at Playback Position |
| `Shift+J` | `SelTrackStartToCursor` | Track Start to Cursor | Select > Region > Track Start to Cursor |
| `Shift+K` | `SelCursorToTrackEnd` | Cursor to Track End | Select > Region > Cursor to Track End |
| `Q` | `ToggleSpectralSelection` | Toggle Spectral Selection | Select > Spectral > Toggle Spectral Selection |
| `Alt+,` | `SelPrevClip` | Previous Clip | Select > Audio Clips > Previous Clip |
| `Alt+.` | `SelNextClip` | Next Clip | Select > Audio Clips > Next Clip |
| `Z` | `ZeroCross` | At Zero Crossings | Select > At Zero Crossings |

## View

| Key | Command | Label | Where |
|---|---|---|---|
| `Ctrl+1` | `ZoomIn` | Zoom In | View > Zoom > Zoom In |
| `Ctrl+2` | `ZoomNormal` | Zoom Normal | View > Zoom > Zoom Normal |
| `Ctrl+3` | `ZoomOut` | Zoom Out | View > Zoom > Zoom Out |
| `Ctrl+E` | `ZoomSel` | Zoom to Selection | View > Zoom > Zoom to Selection |
| `Shift+Z` | `ZoomToggle` | Zoom Toggle | View > Zoom > Zoom Toggle |
| `Ctrl+F` | `FitInWindow` | Fit to Width | View > Track Size > Fit to Width |
| `Ctrl+Shift+F` | `FitV` | Fit to Height | View > Track Size > Fit to Height |
| `Ctrl+Shift+C` | `CollapseAllTracks` | Collapse All Tracks | View > Track Size > Collapse All Tracks |
| `Ctrl+Shift+X` | `ExpandAllTracks` | Expand Collapsed Tracks | View > Track Size > Expand Collapsed Tracks |

## Transport

| Key | Command | Label | Where |
|---|---|---|---|
| `Space` | `DefaultPlayStop` | Play/Stop | Transport > Playing > Play/Stop |
| `X` | `PlayStopSelect` | Play/Stop and Set Cursor | Transport > Playing > Play/Stop and Set Cursor |
| `Shift+Space` | `OncePlayStop` | Play Once/Stop | Transport > Playing > Play Once/Stop |
| `P` | `Pause` | Pause | Transport > Playing > Pause (also Transport > Recording > Pause) |
| `R` | `Record1stChoice` | Record | Transport > Recording > Record |
| `Shift+R` | `Record2ndChoice` | Record New Track | Transport > Recording > Record New Track |
| `Shift+T` | `TimerRecord` | Timer Record... | Transport > Recording > Timer Record... |
| `Shift+D` | `PunchAndRoll` | Punch and Roll Record | Transport > Recording > Punch and Roll Record |
| `J` | `CursTrackStart` | Track Start | Transport > Cursor to > Track Start |
| `K` | `CursTrackEnd` | Track End | Transport > Cursor to > Track End |
| `Home` | `CursProjectStart` | Project Start | Transport > Cursor to > Project Start |
| `End` | `CursProjectEnd` | Project End | Transport > Cursor to > Project End |
| `L` | `TogglePlayRegion` | Enable Looping | Transport > Looping > Enable Looping |
| `Shift+Alt+L` | `ClearPlayRegion` | Clear Loop | Transport > Looping > Clear Loop |
| `Shift+L` | `SetPlayRegionToSelection` | Set Loop to Selection | Transport > Looping > Set Loop to Selection |

## Tracks

| Key | Command | Label | Where |
|---|---|---|---|
| `Ctrl+U` | `MuteAllTracks` | Mute All Tracks | Tracks > Mute/Unmute > Mute All Tracks |
| `Ctrl+Shift+U` | `UnmuteAllTracks` | Unmute All Tracks | Tracks > Mute/Unmute > Unmute All Tracks |
| `Ctrl+Alt+U` | `MuteTracks` | Mute Tracks | Tracks > Mute/Unmute > Mute Tracks |
| `Ctrl+Alt+Shift+U` | `UnmuteTracks` | Unmute Tracks | Tracks > Mute/Unmute > Unmute Tracks |

## Effect

| Key | Command | Label | Where |
|---|---|---|---|
| `E` | `AddRealtimeEffects` | Add Realtime Effects | Effect > Add Realtime Effects |
| `Ctrl+R` | `RepeatLastEffect` | Repeat Last Effect | Effect > Repeat Last Effect |

## Extra

| Key | Command | Label | Where |
|---|---|---|---|
| `B` | `PlayToSelection` | Play to Selection | Extra > Transport > Play to Selection |
| `C` | `PlayCutPreview` | Play Cut Preview | Extra > Transport > Play Cut Preview |
| `U` | `KeyboardScrubBackwards` | Scrub Backwards | Extra > Transport > Scrub Backwards |
| `I` | `KeyboardScrubForwards` | Scrub Forwards | Extra > Transport > Scrub Forwards |
| `F1` | `SelectTool` | Selection Tool | Extra > Tools > Selection Tool |
| `F2` | `EnvelopeTool` | Envelope Tool | Extra > Tools > Envelope Tool |
| `F3` | `DrawTool` | Draw Tool | Extra > Tools > Draw Tool |
| `F6` | `MultiTool` | Multi Tool | Extra > Tools > Multi Tool |
| `Backspace` | `DeleteKey` | Delete Key | Extra > Edit > Delete Key |
| `Delete` | `DeleteKey2` | Delete Key2 | Extra > Edit > Delete Key2 |
| `Left` | `SeekLeftShort` | Short Seek Left During Playback | Extra > Seek > Short Seek Left During Playback |
| `Right` | `SeekRightShort` | Short Seek Right During Playback | Extra > Seek > Short Seek Right During Playback |
| `Shift+Left` | `SeekLeftLong` | Long Seek Left During Playback | Extra > Seek > Long Seek Left During Playback |
| `Shift+Right` | `SeekRightLong` | Long Seek Right During Playback | Extra > Seek > Long Seek Right During Playback |
| `Shift+Home` | `SelStart` | Selection to Start | Extra > Selection > Selection to Start |
| `Shift+End` | `SelEnd` | Selection to End | Extra > Selection > Selection to End |
| `Shift+Left` | `SelExtLeft` | Selection Extend Left | Extra > Selection > Selection Extend Left |
| `Shift+Right` | `SelExtRight` | Selection Extend Right | Extra > Selection > Selection Extend Right |
| `Ctrl+Shift+Right` | `SelCntrLeft` | Selection Contract Left | Extra > Selection > Selection Contract Left |
| `Ctrl+Shift+Left` | `SelCntrRight` | Selection Contract Right | Extra > Selection > Selection Contract Right |
| `Alt+Left` | `MoveToPrevLabel` | Move to Previous Label | Extra > Selection > Move to Previous Label |
| `Alt+Right` | `MoveToNextLabel` | Move to Next Label | Extra > Selection > Move to Next Label |
| `Ctrl+Shift+F6` | `PrevFrame` | Move Backward from Toolbars to Tracks | Extra > Focus > Move Backward from Toolbars to Tracks |
| `Ctrl+F6` | `NextFrame` | Move Forward from Toolbars to Tracks | Extra > Focus > Move Forward from Toolbars to Tracks |
| `Up` | `PrevTrack` | Move Focus to Previous Track | Extra > Focus > Move Focus to Previous Track |
| `Down` | `NextTrack` | Move Focus to Next Track | Extra > Focus > Move Focus to Next Track |
| `Shift+Up` | `ShiftUp` | Move Focus to Previous and Select | Extra > Focus > Move Focus to Previous and Select |
| `Shift+Down` | `ShiftDown` | Move Focus to Next and Select | Extra > Focus > Move Focus to Next and Select |
| `Return` | `Toggle` | Toggle Focused Track | Extra > Focus > Toggle Focused Track |
| `NUMPAD_ENTER` | `ToggleAlt` | Toggle Focused Track | Extra > Focus > Toggle Focused Track |
| `Left` | `CursorLeft` | Cursor Left | Extra > Cursor > Cursor Left |
| `Right` | `CursorRight` | Cursor Right | Extra > Cursor > Cursor Right |
| `,` | `CursorShortJumpLeft` | Cursor Short Jump Left | Extra > Cursor > Cursor Short Jump Left |
| `.` | `CursorShortJumpRight` | Cursor Short Jump Right | Extra > Cursor > Cursor Short Jump Right |
| `Shift+,` | `CursorLongJumpLeft` | Cursor Long Jump Left | Extra > Cursor > Cursor Long Jump Left |
| `Shift+.` | `CursorLongJumpRight` | Cursor Long Jump Right | Extra > Cursor > Cursor Long Jump Right |
| `Shift+G` | `TrackGain` | Change Gain on Focused Track... | Extra > Track > Change Gain on Focused Track... |
| `Shift+M` | `TrackMenu` | Open Menu on Focused Track... | Extra > Track > Open Menu on Focused Track... |
| `Shift+U` | `TrackMute` | Mute/Unmute Focused Track | Extra > Track > Mute/Unmute Focused Track |
| `Shift+S` | `TrackSolo` | Solo/Unsolo Focused Track | Extra > Track > Solo/Unsolo Focused Track |
| `F11` | `FullScreenOnOff` | Enable Full Screen | Extra > Enable Full Screen |

## Keys bound to more than one command
Which one runs depends on the app's state. The condition after each command is its observed precondition (PRECONDITIONS.md); where both are available in the same states, the capture could not tell them apart and the note says so.

- `Left`: `SeekLeftShort` (Short Seek Left During Playback): requires: playback is running; `CursorLeft` (Cursor Left): available in the base state; unavailable when: the project has no tracks | the last edit was undone (here the import, so the project is also empty)
- `Right`: `SeekRightShort` (Short Seek Right During Playback): requires: playback is running; `CursorRight` (Cursor Right): available in the base state; unavailable when: the project has no tracks | the last edit was undone (here the import, so the project is also empty)
- `Shift+Left`: `SeekLeftLong` (Long Seek Left During Playback): requires: playback is running; `SelExtLeft` (Selection Extend Left): available in the base state; unavailable when: the project has no tracks | the last edit was undone (here the import, so the project is also empty)
- `Shift+Right`: `SeekRightLong` (Long Seek Right During Playback): requires: playback is running; `SelExtRight` (Selection Extend Right): available in the base state; unavailable when: the project has no tracks | the last edit was undone (here the import, so the project is also empty)

## Bindable commands without a default key (262)

- **File** (11): Export Other > Export Labels, Export Other > Export MIDI, Import > Labels, Import > MIDI, Import > Raw Data, Open From Cloud, Save Project > Backup Project, Save Project > Save Project As, Save To Cloud, Share Audio, Update Cloud Audio Preview
- **Edit** (12): Audio Clips > Detach at Silences, Audio Clips > Render Pitch and Speed, Audio Clips > Split New, Labeled Audio > Cut, Labeled Audio > Delete, Labeled Audio > Join, Labeled Audio > Silence Audio, Labeled Audio > Split, Labels > Label Editor, Labels > Paste Text to New Label, Labels > Typing Creates New Labels, Metadata Editor
- **Select** (10): Audio Clips > Cursor to Next Clip Boundary, Audio Clips > Previous Clip Boundary to Cursor, Cursor to Stored Cursor Position, None, Region > Retrieve Selection, Region > Store Selection, Region > Track Start to End, Spectral > Next Higher Peak Frequency, Spectral > Next Lower Peak Frequency, Store Cursor Position
- **View** (25): Extra Menus, History, Mixer, Show Clipping in Waveform, Show RMS in Waveform, Skip to > Selection End, Skip to > Selection Start, Timeline > Beats and Measures, Timeline > Minutes and Seconds, Toolbars > Audio Setup Toolbar, Toolbars > Cut/Copy/Paste Toolbar, Toolbars > Device Toolbar, Toolbars > Edit Toolbar, Toolbars > Play-at-Speed Toolbar, Toolbars > Playback Meter Toolbar, Toolbars > Recording Meter Toolbar, Toolbars > Reset Toolbars, Toolbars > Selection Toolbar, Toolbars > Share Audio Toolbar, Toolbars > Snapping Toolbar, Toolbars > Spectral Selection Toolbar, Toolbars > Time Signature Toolbar, Toolbars > Time Toolbar, Toolbars > Tools Toolbar, Toolbars > Transport Toolbar
- **Transport** (15): Cursor to > Next Clip Boundary, Cursor to > Previous Clip Boundary, Cursor to > Selection End, Cursor to > Selection Start, Looping > Set Loop In, Looping > Set Loop Out, Rescan Audio Devices, Scrubbing > Scrub, Scrubbing > Scrub Ruler, Scrubbing > Seek, Transport Options > Continuous scrolling, Transport Options > Enable audible input monitoring, Transport Options > Enable sound activated recording, Transport Options > Hear other tracks during recording, Transport Options > Set sound activation level
- **Tracks** (23): Add New > Label Track, Add New > Mono Track, Add New > Stereo Track, Add New > Time Track, Align Tracks > Align End to End, Align Tracks > Align Together, Align Tracks > End to Cursor/Selection Start, Align Tracks > End to Selection End, Align Tracks > Move Selection with Tracks, Align Tracks > Start to Cursor/Selection Start, Align Tracks > Start to Selection End, Align Tracks > Start to Zero, Keep tracks synchronized (Sync-Lock), Mix > Mix Stereo Down to Mono, Mix > Mix and Render, Mix > Mix and Render to New Track, Pan > Center, Pan > Left, Pan > Right, Remove Tracks, Resample, Sort Tracks > By Name, Sort Tracks > By Start Time
- **Generate** (9): Chirp, DTMF Tones, Noise, Pluck, Plugin Manager, Rhythm Track, Risset Drum, Silence, Tone
- **Effect** (51): Delay and Reverb > Delay, Delay and Reverb > Echo, Delay and Reverb > Reverb, Distortion and Modulation > Distortion, Distortion and Modulation > Phaser, Distortion and Modulation > Tremolo, Distortion and Modulation > Vocoder, Distortion and Modulation > Wahwah, EQ and Filters > Bass and Treble, EQ and Filters > Filter Curve EQ, EQ and Filters > Graphic EQ, EQ and Filters > High-Pass Filter, EQ and Filters > Low-Pass Filter, EQ and Filters > Notch Filter, EQ and Filters > Shelf Filter, Fading > Adjustable Fade, Fading > Crossfade Clips, Fading > Crossfade Tracks, Fading > Fade In, Fading > Fade Out, Fading > Studio Fade Out, Get AI effects, Get more effects, Legacy > Classic Filters, Legacy > Legacy Compressor, Legacy > Legacy Limiter, Noise Removal and Repair > Click Removal, Noise Removal and Repair > Clip Fix, Noise Removal and Repair > Noise Gate, Noise Removal and Repair > Noise Reduction, Noise Removal and Repair > Repair, Pitch and Tempo > Change Pitch, Pitch and Tempo > Change Speed and Pitch, Pitch and Tempo > Change Tempo, Pitch and Tempo > Paulstretch, Pitch and Tempo > Sliding Stretch, Plugin Manager, Special > Invert, Special > Repeat, Special > Reverse, Special > Truncate Silence, Spectral Tools > Spectral Delete, Spectral Tools > Spectral Edit Multi Tool, Spectral Tools > Spectral Edit Parametric EQ, Spectral Tools > Spectral Edit Shelves, Volume and Compression > Amplify, Volume and Compression > Auto Duck, Volume and Compression > Compressor, Volume and Compression > Limiter, Volume and Compression > Loudness Normalization, Volume and Compression > Normalize
- **Analyze** (7): Beat Finder, Contrast, Find Clipping, Label Sounds, Measure RMS, Plot Spectrum, Plugin Manager
- **Tools** (10): Apply Macro > Palette, Macro Manager, Nyquist Plugin Installer, Nyquist Prompt, Plugin Manager, Regular Interval Labels, Reset Configuration, Run Benchmark, Sample Data Export, Sample Data Import
- **Extra** (74): Device > Change Audio Host, Device > Change Playback Device, Device > Change Recording Channels, Device > Change Recording Device, Edit > Time Shift Left, Edit > Time Shift Right, Export > Export Selected Audio, Export > Export as FLAC, Export > Export as MP3, Export > Export as OGG, Export > Export as WAV, Focus > Move Focus to First Track, Focus > Move Focus to Last Track, Mixer > Adjust Playback Volume, Mixer > Adjust Recording Volume, Mixer > Decrease Playback Volume, Mixer > Decrease Recording Volume, Mixer > Increase Playback Volume, Mixer > Increase Recording Volume, Play-at-Speed > Adjust Playback Speed, Play-at-Speed > Decrease Playback Speed, Play-at-Speed > Increase Playback Speed, Play-at-Speed > Play Cut Preview-at-Speed, Play-at-Speed > Play-at-Speed, Play-at-Speed > Play-at-Speed Once, Scriptables I > Get Preference, Scriptables I > Select Frequencies, Scriptables I > Select Time, Scriptables I > Select Tracks, Scriptables I > Set Clip, Scriptables I > Set Envelope, Scriptables I > Set Label, Scriptables I > Set Preference, Scriptables I > Set Project, Scriptables I > Set Track Audio, Scriptables I > Set Track Status, Scriptables I > Set Track Visuals, Scriptables II > Compare Audio, Scriptables II > Export, Scriptables II > Get Info, Scriptables II > Help, Scriptables II > Import, Scriptables II > Message, Scriptables II > Move Mouse, Scriptables II > Open Project, Scriptables II > Save Project, Scriptables II > Select, Scriptables II > Set Track, Selection > Set (or Extend) Left Selection, Selection > Set (or Extend) Right Selection, Selection > Snap-To Nearest, Selection > Snap-To Off, Selection > Snap-To Prior, Tools > Next Tool, Tools > Previous Tool, Track > Change Pan on Focused Track, Track > Decrease Gain on Focused Track, Track > Delete Focused Track, Track > Increase Gain on Focused Track, Track > Move Focused Track Down, Track > Move Focused Track Up, Track > Move Focused Track to Bottom, Track > Move Focused Track to Top, Track > Pan Left on Focused Track, Track > Pan Right on Focused Track, Transport > Play After Selection End, Transport > Play After Selection Start, Transport > Play Before Selection End, Transport > Play Before Selection Start, Transport > Play Before and After Selection End, Transport > Play Before and After Selection Start, Transport > Play Once, Transport > Play One Second, Transport > Stop
- **Help** (10): About Audacity, Audacity Support, Check for Updates, Diagnostics > Audio Device Info, Diagnostics > Generate Support Data, Diagnostics > MIDI Device Info, Diagnostics > Show Log, Link audio.com account, Manual, Quick Help
- **Not in any menu** (5): Next Window `NextWindow`, Prev Window `PrevWindow`, Repeat Last Analyzer `RepeatLastAnalyzer`, Repeat Last Generator `RepeatLastGenerator`, Repeat Last Tool `RepeatLastTool`
