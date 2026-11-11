# Dialogs and settings

Every dialog the menus open, with each field's default, range or options and units. Captured from a fresh profile, so current values are the factory defaults.
Captured by opening each dialog and reading its controls, then closing it without applying anything. Ranges of sliders are converted to the field's units where the slider is linear (see the note in a row when this was estimated or the slider is non-linear). Custom-drawn areas (graphs, curves, meters) are listed by count only: their contents are not readable as controls; see the screenshot.

**Index:** File, Edit, View, Transport, Tracks, Generate, Effect, Analyze, Tools, Extra, Help


## File

### Open

`File > Open...` · command `Open` · window "Select one or more files" 571×424 · [screenshot](../evidence/dialogs/img/1.png)

| Field | Control | Default | Range / options | Units |
|---|---|---|---|---|
| Look in: | dropdown | (folder list of the standard file dialog, not recorded) |  |  |
| (no label) | native-toolbar |  |  |  |
| (no label) | native-toolbar |  |  |  |
| (no label) | list | 0 rows (Name, Date modified, Type, Size) |  |  |
| File name: | dropdown |  |  |  |
| (no label) | dropdown |  |  |  |
| (no label) | text field |  |  |  |
| Files of type: | dropdown | All files | All files, All supported files, AUP3 project files (*.aup3), AUP project files (*.aup), WAV, AIFF, and other uncompressed types, Ogg Vorbis files, FLAC files, MP3 files, List of Files in basic text format, WavPack files, MIDI files, FFmpeg-compatible files, Opus files |  |

Buttons: Open, Cancel. 1 custom-drawn area(s).

### Export Audio

`File > Export Audio...` · command `Export` · window "Audacity" 856×594 · [screenshot](../evidence/dialogs/img/2.png)

| Field | Control | Default | Range / options | Units |
|---|---|---|---|---|
| Don't show again | checkbox | off |  |  |

Buttons: Share to audio.com, Export to computer.


After **Export to computer**, the dialog "Export Audio" opens ([screenshot](../evidence/dialogs/export-audio-next.png)):

| Field | Control | Default | Range / options | Units |
|---|---|---|---|---|
| File Name: | text field | gap_sine_2s_silence.wav |  |  |
| Folder: | text field | %USERPROFILE%\Documents\Audacity |  |  |
| Format: | dropdown | WAV (Microsoft) | WAV (Microsoft), Other uncompressed files, MP3 Files, Ogg Vorbis Files, Opus Files, FLAC Files, WavPack Files, M4A (AAC) Files (FFmpeg), AC3 Files (FFmpeg), AMR (narrow band) Files (FFmpeg), WMA (version 2) Files (FFmpeg), Custom FFmpeg Export, MP2 Files, (external program) |  |
| Audio options: Mono | radio button | off |  |  |
| Audio options: Stereo | radio button | on |  |  |
| Audio options: Custom mapping | radio button | off |  |  |
| Audio options: Sample Rate | dropdown | 44100 Hz | 8000 Hz, 11025 Hz, 16000 Hz, 22050 Hz, 32000 Hz, 44100 Hz, 48000 Hz, 88200 Hz, 96000 Hz, 176400 Hz, 192000 Hz, 352800 Hz, 384000 Hz, Other... |  |
| Audio options: Encoding | dropdown | Signed 16-bit PCM | Signed 16-bit PCM, Signed 24-bit PCM, Signed 32-bit PCM, Unsigned 8-bit PCM, 32-bit float, 64-bit float, U-Law, A-Law, IMA ADPCM, Microsoft ADPCM, GSM 6.10, 32kbs G721 ADPCM, 16kbs NMS ADPCM, 24kbs NMS ADPCM, 32kbs NMS ADPCM |  |
| Entire Project | radio button | on |  |  |
| Multiple Files | radio button | off |  |  |
| Current Selection | radio button | off |  |  |
| Trim blank space before first clip | checkbox | off |  |  |

Buttons: Browse..., Configure, Edit Metadata..., Cancel, Export.

### Export Labels

`File > Export Other > Export Labels...` · command `ExportLabels` · window "Export Labels As:" 571×424 · [screenshot](../evidence/dialogs/img/3.png)

| Field | Control | Default | Range / options | Units |
|---|---|---|---|---|
| Save in: | dropdown | (folder list of the standard file dialog, not recorded) |  |  |
| (no label) | native-toolbar |  |  |  |
| (no label) | native-toolbar |  |  |  |
| (no label) | list | 0 rows (Name, Date modified, Type, Size) |  |  |
| File name: | dropdown | Labels 1.txt |  |  |
| (no label) | dropdown |  |  |  |
| (no label) | text field | Labels 1.txt |  |  |
| Save as type: | dropdown | Text files (*.txt) | Text files (*.txt), SubRip text file (*.srt), WebVTT file (*.vtt) |  |

Buttons: Save, Cancel. 1 custom-drawn area(s).

### Export MIDI

`File > Export Other > Export MIDI...` · command `ExportMIDI` · window "Export MIDI As:" 571×424 · [screenshot](../evidence/dialogs/second-state/img/6.png)

Captured in another state: a note track (imported one-note MIDI file) and all tracks selected.

| Field | Control | Default | Range / options | Units |
|---|---|---|---|---|
| Save in: | dropdown | (folder list of the standard file dialog, not recorded) |  |  |
| (no label) | native-toolbar |  |  |  |
| (no label) | native-toolbar |  |  |  |
| (no label) | list | 0 rows (Name, Date modified, Type, Size) |  |  |
| File name: | dropdown |  |  |  |
| (no label) | dropdown |  |  |  |
| (no label) | text field |  |  |  |
| Save as type: | dropdown | MIDI file (*.mid) | MIDI file (*.mid), Allegro file (*.gro) |  |

Buttons: Save, Cancel. 1 custom-drawn area(s).

### Audio

`File > Import > Audio...` · command `ImportAudio` · window "Select one or more files" 571×424 · [screenshot](../evidence/dialogs/img/4.png)

| Field | Control | Default | Range / options | Units |
|---|---|---|---|---|
| Look in: | dropdown | (folder list of the standard file dialog, not recorded) |  |  |
| (no label) | native-toolbar |  |  |  |
| (no label) | native-toolbar |  |  |  |
| (no label) | list | 4 rows (Name, #, Title, Contributing artists, Album) | gap_sine_2s_silence.wav \|  \|  \|  \| ; ramp440_1s.wav \|  \|  \|  \| ; sine440_-6dB_1s.wav \|  \|  \|  \| ; stereo_L440_Rsilent_1s.wav \|  \|  \|  \|  |  |
| File name: | dropdown |  |  |  |
| (no label) | dropdown |  |  |  |
| (no label) | text field |  |  |  |
| Files of type: | dropdown | All files | All files, All supported files, AUP3 project files (*.aup3), AUP project files (*.aup), WAV, AIFF, and other uncompressed types, Ogg Vorbis files, FLAC files, MP3 files, List of Files in basic text format, WavPack files, MIDI files, FFmpeg-compatible files, Opus files |  |

Buttons: Open, Cancel. 1 custom-drawn area(s).

### MIDI

`File > Import > MIDI...` · command `ImportMIDI` · window "Select a MIDI file" 571×424 · [screenshot](../evidence/dialogs/img/5.png)

| Field | Control | Default | Range / options | Units |
|---|---|---|---|---|
| Look in: | dropdown | (folder list of the standard file dialog, not recorded) |  |  |
| (no label) | native-toolbar |  |  |  |
| (no label) | native-toolbar |  |  |  |
| (no label) | list | 0 rows (Name, Date modified, Type, Size) |  |  |
| File name: | dropdown |  |  |  |
| (no label) | dropdown |  |  |  |
| (no label) | text field |  |  |  |
| Files of type: | dropdown | MIDI and Allegro files (*.mid;*.midi;*.gro) | MIDI and Allegro files (*.mid;*.midi;*.gro), MIDI files (*.mid;*.midi), Allegro files (*.gro), All files |  |

Buttons: Open, Cancel. 1 custom-drawn area(s).

### Labels

`File > Import > Labels...` · command `ImportLabels` · window "Select a text file containing labels" 571×424 · [screenshot](../evidence/dialogs/img/6.png)

| Field | Control | Default | Range / options | Units |
|---|---|---|---|---|
| Look in: | dropdown | (folder list of the standard file dialog, not recorded) |  |  |
| (no label) | native-toolbar |  |  |  |
| (no label) | native-toolbar |  |  |  |
| (no label) | list | 0 rows (Name, Date modified, Type, Size) |  |  |
| File name: | dropdown |  |  |  |
| (no label) | dropdown |  |  |  |
| (no label) | text field |  |  |  |
| Files of type: | dropdown | Text files (*.txt) | Text files (*.txt), SubRip text file (*.srt), All files |  |

Buttons: Open, Cancel. 1 custom-drawn area(s).

### Raw Data

`File > Import > Raw Data...` · command `ImportRaw` · window "Select one or more files" 571×424 · [screenshot](../evidence/dialogs/img/7.png)

| Field | Control | Default | Range / options | Units |
|---|---|---|---|---|
| Look in: | dropdown | (folder list of the standard file dialog, not recorded) |  |  |
| (no label) | native-toolbar |  |  |  |
| (no label) | native-toolbar |  |  |  |
| (no label) | list | 4 rows (Name, #, Title, Contributing artists, Album) | gap_sine_2s_silence.wav \|  \|  \|  \| ; ramp440_1s.wav \|  \|  \|  \| ; sine440_-6dB_1s.wav \|  \|  \|  \| ; stereo_L440_Rsilent_1s.wav \|  \|  \|  \|  |  |
| File name: | dropdown |  |  |  |
| (no label) | dropdown |  |  |  |
| (no label) | text field |  |  |  |
| Files of type: | dropdown | All files | All files, All supported files, AUP3 project files (*.aup3), AUP project files (*.aup), WAV, AIFF, and other uncompressed types, Ogg Vorbis files, FLAC files, MP3 files, List of Files in basic text format, WavPack files, MIDI files, FFmpeg-compatible files, Opus files |  |

Buttons: Open, Cancel. 1 custom-drawn area(s).


## Edit

### Pitch and Speed

`Edit > Audio Clips > Pitch and Speed...` · command `ChangePitchAndSpeed` · window "Pitch and Speed - gap_sine_2s_silence" 304×228 · [screenshot](../evidence/dialogs/second-state/img/1.png)

Captured in another state: first clip selected by double-click.

| Field | Control | Default | Range / options | Units |
|---|---|---|---|---|
| Clip Pitch: semitones: | text field | 0 | −12 … 12 (spin buttons) | cents: |
| Clip Pitch | text field | 0 | −100 … 100 (spin buttons) |  |
| Clip Speed: speed %:  | text field | 100 |  |  |
| General: Optimize for Voice | checkbox | off |  |  |
### Label Editor

`Edit > Labels > Label Editor` · command `EditLabels` · window "Edit Labels" 801×339 · [screenshot](../evidence/dialogs/img/9.png)


Buttons: Insert, Delete, Import..., Export..., OK, Cancel, Help. 2 custom-drawn area(s).

### Metadata Editor

`Edit > Metadata Editor` · command `EditMetaData` · window "Edit Metadata Tags" 484×392 · [screenshot](../evidence/dialogs/img/10.png)


Buttons: Add, Remove, Clear, Edit..., Reset..., Load..., Save..., Set Default, OK, Cancel, Help. 2 custom-drawn area(s).

### Preferences

`Edit > Preferences` · command `Preferences` · window "Preferences: Audio Settings" 830×491 · [screenshot](../evidence/dialogs/img/11.png)

#### Preferences: Audio Settings

| Field | Control | Default | Range / options | Units |
|---|---|---|---|---|
| Interface: Host: | dropdown | MME | MME, Windows DirectSound, Windows WASAPI |  |
| Playback: Device: | dropdown | Realtek HD Audio 2nd output (Re | Microsoft Sound Mapper - Output, Realtek HD Audio 2nd output (Re, ZOWIE XL LCD (NVIDIA High Defin, DELL SE2417HG (NVIDIA High Defi |  |
| Recording: Device: | dropdown | Microphone (Realtek(R) Audio) | Microsoft Sound Mapper - Input, Microphone (Realtek(R) Audio) |  |
| Recording: Channels: | dropdown | 2 (Stereo) | 1 (Mono), 2 (Stereo) |  |
| Quality: Project Sample Rate: | dropdown | 44100 Hz | 8000 Hz, 11025 Hz, 16000 Hz, 22050 Hz, 32000 Hz, 44100 Hz, 48000 Hz, 88200 Hz, 96000 Hz, 176400 Hz, 192000 Hz, 352800 Hz, 384000 Hz, Other... |  |
| Quality | text field | 44100 |  |  (disabled) |
| Quality: Default Sample Rate: | dropdown | 44100 Hz | 8000 Hz, 11025 Hz, 16000 Hz, 22050 Hz, 32000 Hz, 44100 Hz, 48000 Hz, 88200 Hz, 96000 Hz, 176400 Hz, 192000 Hz, 352800 Hz, 384000 Hz, Other... |  |
| Quality | text field | 44100 |  |  (disabled) |
| Quality: Default Sample Format: | dropdown | 32-bit float | 16-bit, 24-bit, 32-bit float |  |
| Latency: Buffer length: | text field | 100 |  | milliseconds |
| Latency: Latency compensation: | text field | -130 |  | milliseconds |

Buttons: Sample Rate used when recording new tracks, mixing down tracks and for playback in this project., OK, Cancel, Help.

#### Preferences: Playback

| Field | Control | Default | Range / options | Units |
|---|---|---|---|---|
| Effects Preview: Length: | text field | 6 |  | seconds |
| Cut Preview: Before cut region: | text field | 2 |  | seconds |
| Cut Preview: After cut region: | text field | 1 |  | seconds |
| Seek Time when playing: Short period: | text field | 1 |  | seconds |
| Seek Time when playing: Long period: | text field | 15 |  | seconds |
| Options: Micro-fades | checkbox | off |  |  |
| Options: Always scrub unpinned | checkbox | on |  |  |

Buttons: OK, Cancel, Help.

#### Preferences: Recording

| Field | Control | Default | Range / options | Units |
|---|---|---|---|---|
| Options: Hear other tracks while recording (overdub) | checkbox | on |  |  |
| Options: Audible input monitoring | checkbox | off |  |  |
| Options: Record on a new track | checkbox | off |  |  |
| Options: Detect dropouts | checkbox | on |  |  |
| Sound Activated Recording: Enable | checkbox | off |  |  |
| Sound Activated Recording | slider | -50 | steps -60 … 0 |  |
| Name newly recorded tracks: Custom Track Name | checkbox | off |  |  |
| Name newly recorded tracks: With: | text field | Recorded_Audio |  |  (disabled) |
| Name newly recorded tracks: Track Number | checkbox | off |  |  |
| Name newly recorded tracks: System Date | checkbox | off |  |  |
| Name newly recorded tracks: System Time | checkbox | off |  |  |
| Punch and Roll Recording: Pre-roll: | text field | 5 |  | seconds |
| Punch and Roll Recording: Crossfade: | text field | 10 |  | milliseconds |

Buttons: OK, Cancel, Help.

#### Preferences: MIDI Devices

| Field | Control | Default | Range / options | Units |
|---|---|---|---|---|
| Interface: Host: | dropdown | MMSystem | MMSystem |  |
| Playback: Device: | dropdown | Microsoft MIDI Mapper | Microsoft MIDI Mapper, Microsoft GS Wavetable Synth |  |
| Playback: MIDI Synth Latency (ms): | text field | 5 |  |  |

Buttons: OK, Cancel, Help.

#### Preferences: Quality

| Field | Control | Default | Range / options | Units |
|---|---|---|---|---|
| Real-time Conversion: Sample Rate Converter: | dropdown | Best Quality (Slowest) | Low Quality (Fastest), Medium Quality, High Quality, Best Quality (Slowest) |  |
| Real-time Conversion: Dither: | dropdown | None | None, Rectangle, Triangle, Shaped |  |
| High-quality Conversion: Sample Rate Converter: | dropdown | Best Quality (Slowest) | Low Quality (Fastest), Medium Quality, High Quality, Best Quality (Slowest) |  |
| High-quality Conversion: Dither: | dropdown | Shaped | None, Rectangle, Triangle, Shaped |  |

Buttons: OK, Cancel, Help.

#### Preferences: Interface

| Field | Control | Default | Range / options | Units |
|---|---|---|---|---|
| Display: Language: | dropdown | System | System, Afrikaans, Bahasa Indonesia, Bosanski, Català, Corsu, Cymraeg, Dansk, Deutsch, English, Español, Euskara, Euskara (Espainiako), Français, Gaeilge, … (59 options) |  |
| Display: Theme: | dropdown | Light | Classic, Light, Dark, High Contrast, Custom |  |
| Display: Meter dB range: | dropdown | -60 dB (PCM range of 10 bit samples) | -36 dB (shallow range for high-amplitude editing), -48 dB (PCM range of 8 bit samples), -60 dB (PCM range of 10 bit samples), -72 dB (PCM range of 12 bit samples), -84 dB (PCM range of 14 bit samples), -96 dB (PCM range of 16 bit samples), -120 dB (approximate limit of human hearing), -145 dB (PCM range of 24 bit samples) |  |
| Options: Show 'How to Get Help' at launch | checkbox | on |  |  |
| Options: Show extra menus | checkbox | on |  |  |
| Options: Beep on completion of longer activities | checkbox | off |  |  |
| Options: Retain labels if selection snaps to a label | checkbox | off |  |  |
| Options: Use mostly Left-to-Right layouts in RTL languages | checkbox | on |  |  |

Buttons: OK, Cancel, Help.

#### Preferences: Tracks

| Field | Control | Default | Range / options | Units |
|---|---|---|---|---|
| Display: Auto-fit track height | checkbox | off |  |  |
| Display: Use half-wave display when collapsed | checkbox | off |  |  |
| Display: Auto-scroll if head unpinned | checkbox | on |  |  |
| Display: Default view mode: | dropdown | Waveform | Waveform, Spectrogram, Multi-view |  |
| Display: Default Waveform scale: | dropdown | Linear (amp) | Linear (amp), Logarithmic (dB), Linear (dB) |  |
| Display: Display samples: | dropdown | Stem plot | Connect dots, Stem plot |  |
| Display: Default audio track name: | text field | Audio |  |  |
| Zoom Toggle: Preset 1: | dropdown | Zoom Default | Fit to Width, Zoom to Selection, Zoom Default, Minutes, Seconds, 5ths of Seconds, 10ths of Seconds, 20ths of Seconds, 50ths of Seconds, 100ths of Seconds, 500ths of Seconds, MilliSeconds, Samples, 4 Pixels per Sample, Max Zoom | Preset 2: |
| Zoom Toggle | dropdown | 4 Pixels per Sample | Fit to Width, Zoom to Selection, Zoom Default, Minutes, Seconds, 5ths of Seconds, 10ths of Seconds, 20ths of Seconds, 50ths of Seconds, 100ths of Seconds, 500ths of Seconds, MilliSeconds, Samples, 4 Pixels per Sample, Max Zoom |  |

Buttons: OK, Cancel, Help.

#### Preferences: Tracks Behaviors

| Field | Control | Default | Range / options | Units |
|---|---|---|---|---|
| Behaviors: Select all audio, if selection required | checkbox | off |  |  |
| Behaviors: Enable cut lines | checkbox | off |  |  |
| Behaviors: Editing a clip can move other clips | checkbox | off |  |  |
| Behaviors: Always paste audio as new clips | checkbox | off |  |  |
| Behaviors: "Move track focus" cycles repeatedly through tracks | checkbox | off |  |  |
| Behaviors: Type to create a label | checkbox | off |  |  |
| Behaviors: Use dialog for the name of a new label | checkbox | off |  |  |
| Behaviors: Solo Button: | dropdown | Multi-track | Multi-track, Simple |  |
| Pasted audio: Paste audio from other Audacity project as | radio button | off |  |  |
| Pasted audio: Smart clip. The entire source clip will be pasted into your project, allowing you to access trimmed audio data anytime. | radio button | off |  |  |
| Pasted audio: Selected audio only. Only the selected portion of the source clip will be pasted. | radio button | on |  |  |

Buttons: OK, Cancel, Help.

#### Preferences: Spectrograms

| Field | Control | Default | Range / options | Units |
|---|---|---|---|---|
| Scale: Scale: | dropdown | Mel | Linear, Logarithmic, Mel, Bark, ERB, Period |  |
| Scale: Min Frequency (Hz): | text field | 0 |  |  |
| Scale: Max Frequency (Hz): | text field | 20000 |  |  |
| Colors: Gain (dB): | text field | 20 |  |  |
| Colors: Range (dB): | text field | 80 |  |  |
| Colors: High boost (dB/dec): | text field | 0 |  |  |
| Colors: Scheme: | dropdown | Color (Roseus) | Color (Roseus), Color (classic), Grayscale, Inverse grayscale |  |
| Algorithm: Algorithm: | dropdown | Frequencies | Frequencies, Reassignment, Pitch (EAC) |  |
| Algorithm: Window size: | dropdown | 2048 | 8 - most wideband, 16, 32, 64, 128, 256, 512, 1024, 2048, 4096, 8192, 16384, 32768 - most narrowband |  |
| Algorithm: Window type: | dropdown | Hann | Rectangular, Bartlett, Hamming, Hann, Blackman, Blackman-Harris, Welch, Gaussian(a=2.5), Gaussian(a=3.5), Gaussian(a=4.5) |  |
| Algorithm: Zero padding factor: | dropdown | 2 | 1, 2, 4, 8, 16 |  |
| Enable Spectral Selection | checkbox | on |  |  |

Buttons: OK, Cancel, Help, Preview.

#### Preferences: Import / Export

| Field | Control | Default | Range / options | Units |
|---|---|---|---|---|
| Exported Label Style:: Standard | radio button | on |  |  |
| Exported Label Style:: Extended (with frequency ranges) | radio button | off |  |  |
| Exported Allegro (.gro) files save time as:: Seconds | radio button | on |  |  |
| Exported Allegro (.gro) files save time as:: Beats | radio button | off |  |  |
| When importing a music loop into an empty project, Audacity will:: Switch view to Beats and Measures and align with musical grid | radio button | off |  |  |
| When importing a music loop into an empty project, Audacity will:: Ask me each time | radio button | on |  |  |
| When importing a music loop into an empty project, Audacity will:: Do nothing | radio button | off |  |  |
| When importing a music loop into an existing (non-empty) project, Audacity will:: Always match the loop tempo to the project tempo | radio button | off |  |  |
| When importing a music loop into an existing (non-empty) project, Audacity will:: Only match the loop tempo to the project tempo when the ruler displays "Beats and Measures" | radio button | on |  |  |
| When importing a music loop into an existing (non-empty) project, Audacity will:: Do nothing | radio button | off |  |  |

Buttons: OK, Cancel, Help.

#### Preferences: Extended Import

| Field | Control | Default | Range / options | Units |
|---|---|---|---|---|
| Attempt to use filter in OpenFile dialog first | checkbox | on |  |  |
| Rules to choose import filters: panel | custom-compact-control (button-sized) |  |  |  |
| Rules to choose import filters | list | 0 rows (Importer order) |  |  |

Buttons: Move rule up, Move rule down, Move filter up, Move filter down, Add new rule, Delete selected rule, OK, Cancel, Help. 2 custom-drawn area(s).

#### Preferences: Libraries

| Field | Control | Default | Range / options | Units |
|---|---|---|---|---|
| LAME MP3 Export Library: LAME 3.100 (Built-in) | custom-compact-control (button-sized) |  |  |  |

Buttons: Locate..., Download, OK, Cancel, Help. 1 custom-drawn area(s).

#### Preferences: Directories

| Field | Control | Default | Range / options | Units |
|---|---|---|---|---|
| Default directories: Open: | text field |  |  |  |
| Default directories: Save: | text field |  |  |  |
| Default directories: Import: | text field |  |  |  |
| Default directories: Export: | text field |  |  |  |
| Default directories: Macro output: | text field |  |  |  |
| Temporary files directory: Location: | text field | %USERPROFILE%\AppData\Local\Audacity\SessionData |  |  |

Buttons: Browse..., OK, Cancel, Help. 1 custom-drawn area(s).

#### Preferences: Effects

| Field | Control | Default | Range / options | Units |
|---|---|---|---|---|
| Effect Options: Effect menu organization: | dropdown | Group by category | Sort by effect name, Sort by publisher and effect name, Sort by type and effect name, Group by publisher, Group by type, Group by category, Group by type and publisher |  |
| Effect Options: Realtime effect organization: | dropdown | Group by type and publisher | Sort by effect name, Sort by publisher and effect name, Sort by type and effect name, Group by publisher, Group by type, Group by category, Group by type and publisher |  |
| Skip effects scanning at startup | checkbox | off |  |  |

Buttons: Add new location, Open Plugin Manager, OK, Cancel, Help.

#### Preferences: Shortcuts

| Field | Control | Default | Range / options | Units |
|---|---|---|---|---|
| Key Bindings: Tree | radio button | on |  |  |
| Key Bindings: Name | radio button | off |  |  |
| Key Bindings: Key | radio button | off |  |  |
| Key Bindings: Search: | text field |  |  |  |
| Key Bindings | text field |  |  |  (disabled) |

Buttons: Set, Clear, Import..., Export..., Defaults, OK, Cancel, Help. 1 custom-drawn area(s).

#### Preferences: Cloud

| Field | Control | Default | Range / options | Units |
|---|---|---|---|---|
| Export behavior: Show 'How would you like to export?' dialog | checkbox | on |  |  |
| Save behavior: Always ask | radio button | on |  |  |
| Save behavior: Always save to cloud | radio button | off |  |  |
| Save behavior: Always save to the computer | radio button | off |  |  |
| Temporary Cloud files directory: Location: | text field | %USERPROFILE%\AppData\Roaming\audacity\CloudProjects |  |  |
| Temporary Cloud files directory: Remove temporary files after: | text field | 30 |  | days |

Buttons: Sign in, Browse..., OK, Cancel, Help. 1 custom-drawn area(s).

#### Preferences: Modules

| Field | Control | Default | Range / options | Units |
|---|---|---|---|---|
| mod-aup | dropdown | Enabled | Disabled, Enabled, Always ask, Failed, No choice made |  |
| mod-cl | dropdown | Enabled | Disabled, Enabled, Always ask, Failed, No choice made |  |
| mod-cloud-audiocom | dropdown | Enabled | Disabled, Enabled, Always ask, Failed, No choice made |  |
| mod-ffmpeg | dropdown | Enabled | Disabled, Enabled, Always ask, Failed, No choice made |  |
| mod-flac | dropdown | Enabled | Disabled, Enabled, Always ask, Failed, No choice made |  |
| mod-lof | dropdown | Enabled | Disabled, Enabled, Always ask, Failed, No choice made |  |
| mod-midi-import-export | dropdown | Enabled | Disabled, Enabled, Always ask, Failed, No choice made |  |
| mod-mp2 | dropdown | Enabled | Disabled, Enabled, Always ask, Failed, No choice made |  |
| mod-mp3 | dropdown | Enabled | Disabled, Enabled, Always ask, Failed, No choice made |  |
| mod-mpg123 | dropdown | Enabled | Disabled, Enabled, Always ask, Failed, No choice made |  |
| mod-musehub-ui | dropdown | Enabled | Disabled, Enabled, Always ask, Failed, No choice made |  |
| mod-ogg | dropdown | Enabled | Disabled, Enabled, Always ask, Failed, No choice made |  |
| mod-opus | dropdown | Enabled | Disabled, Enabled, Always ask, Failed, No choice made |  |
| mod-pcm | dropdown | Enabled | Disabled, Enabled, Always ask, Failed, No choice made |  |
| mod-script-pipe | dropdown | No choice made | Disabled, Enabled, Always ask, Failed, No choice made |  |
| mod-wavpack | dropdown | Enabled | Disabled, Enabled, Always ask, Failed, No choice made |  |

Buttons: OK, Cancel, Help.

#### Preferences: Application

| Field | Control | Default | Range / options | Units |
|---|---|---|---|---|
| Update notifications: Check for updates | checkbox | on |  |  |
| Update notifications: <A HREF="https://www.audacityteam.org/desktop-privacy-notice/">our Privacy Policy</A> | link |  |  |  |
| UUID: Usage info (UUID) | checkbox | off |  |  |
| UUID: <A HREF="https://www.audacityteam.org/desktop-privacy-notice/">our Privacy Policy</A> | link |  |  |  |

Buttons: OK, Cancel, Help.


## View

### History

`View > History` · command `UndoHistory` · window "History" 350×347 · [screenshot](../evidence/dialogs/img/12.png)

| Field | Control | Default | Range / options | Units |
|---|---|---|---|---|
| Manage History | list | 6 rows (Action, Used Space) | Created new project \| 0.0 bytes; Imported '%USERPROFILE%\AppData\Local\Temp\claude\b22dce2a116f5833\ca10976a-46f4-4d1a-8e7e-41d4dd01cf2b\scratchpad\l3\fixtures\gap_sine_2s_silence.wav' \| 0.0 bytes; Detached 3.00 seconds at t=0.00 \| 0.0 bytes; Imported '%USERPROFILE%\AppData\Local\Temp\claude\b22dce2a116f5833\ca10976a-46f4-4d1a-8e7e-41d4dd01cf2b\scratchpad\l3\fixtures\stereo_L440_Rsilent_1s.wav' \| 0.0 bytes; Added label \| 0.0 bytes; Created new time track \| 876.5 KB |  |
| Manage History: Total space used | text field | 876.5 KB |  |  |
| Manage History: Clipboard space used | text field | 0.0 bytes |  |  |

Buttons: OK, Help. 1 custom-drawn area(s).

### Mixer

`View > Mixer` · command `MixerBoard` · window "Audacity Mixer - gap_sine_2s_silence" 256×460 · [screenshot](../evidence/dialogs/img/13.png)

| Field | Control | Default | Range / options | Units |
|---|---|---|---|---|
| gap_sine_2s_silence | custom-compact-control (button-sized) |  |  |  |
| stereo_L440_Rsilent_1s | custom-compact-control (button-sized) |  |  |  |

10 custom-drawn area(s).


## Transport

### Timer Record

`Transport > Recording > Timer Record...` · command `TimerRecord` · window "Timer Recording" 366×177 · [screenshot](../evidence/dialogs/img/14.png)


Buttons: OK.

### Set sound activation level

`Transport > Transport Options > Set sound activation level...` · command `SoundActivationLevel` · window "Sound Activated Record" 446×139 · [screenshot](../evidence/dialogs/img/15.png)

| Field | Control | Default | Range / options | Units |
|---|---|---|---|---|
| (no label) | slider | -50 | steps -60 … 0 |  |

Buttons: OK, Cancel.


## Tracks

### Resample

`Tracks > Resample...` · command `Resample` · window "Resample" 266×142 · [screenshot](../evidence/dialogs/img/16.png)

| Field | Control | Default | Range / options | Units |
|---|---|---|---|---|
| New sample rate (Hz): | dropdown | 44100 | 8000, 11025, 16000, 22050, 32000, 44100, 48000, 88200, 96000, 176400, 192000, 352800, 384000 |  |
| (no label) | text field | 44100 |  |  |

Buttons: OK, Cancel.


## Generate

### Plugin Manager

`Generate > Plugin Manager` · command `ManageGenerators` · window "Manage Plugins" 872×445 · [screenshot](../evidence/dialogs/img/17.png)

| Field | Control | Default | Range / options | Units |
|---|---|---|---|---|
| Show: | dropdown | All | All, Disabled, Enabled | Type: |
| (no label) | dropdown | All | All, Native Audacity, LADSPA, LV2, Nyquist, VST, VST3, Vamp | Category: |
| (no label) | dropdown | Generator | All, Generator, Effect, Analyzer, Tool | Search: |
| (no label) | text field |  |  |  |

Buttons: Rescan, Get more effects..., OK, Cancel. 2 custom-drawn area(s).

### Chirp

`Generate > Chirp...` · command `Effect_Audacity_Audacity_Chirp_Built-in Effect: Chirp` · window "Chirp" 366×296 · [screenshot](../evidence/dialogs/img/18.png)

| Field | Control | Default | Range / options | Units |
|---|---|---|---|---|
| Waveform: | dropdown | Sine | Sine, Square, Sawtooth, Square, no alias, Triangle |  |
| Frequency (Hz): | text field | 440 | 1 … 22050 (exact: typed values) |  |
| (no label) | text field | 1320 | 0 … 1 (exact: typed values) |  |
| Amplitude (0-1): | text field | 0.8 | 0 … 1 (exact: typed values) |  |
| (no label) | text field | 0.1 | 0 … 1 (exact: typed values) |  |
| Interpolation: | dropdown | Linear | Linear, Logarithmic |  |

Buttons: Presets & settings, Preview, Cancel, Generate. 1 custom-drawn area(s).

### DTMF Tones

`Generate > DTMF Tones...` · command `Effect_Audacity_Audacity_DTMF Tones_Built-in Effect: DTMF Tones` · window "DTMF Tones" 377×319 · [screenshot](../evidence/dialogs/img/19.png)

| Field | Control | Default | Range / options | Units |
|---|---|---|---|---|
| DTMF sequence: | text field | audacity |  |  |
| Amplitude (0-1): | text field | 0.8 | (not checked while typing (may be checked on Apply)) |  |
| (no label) | slider | 550 | steps 0 … 1000 |  |

Buttons: Presets & settings, Preview, Cancel, Generate. 1 custom-drawn area(s).

### Noise

`Generate > Noise...` · command `Effect_Audacity_Audacity_Noise_Built-in Effect: Noise` · window "Noise" 366×205 · [screenshot](../evidence/dialogs/img/20.png)

| Field | Control | Default | Range / options | Units |
|---|---|---|---|---|
| Noise type: | dropdown | White | White, Pink, Brownian |  |
| Amplitude (0-1): | text field | 0.8 | (not checked while typing (may be checked on Apply)) |  |

Buttons: Presets & settings, Preview, Cancel, Generate. 1 custom-drawn area(s).

### Pluck

`Generate > Pluck...` · command `Effect_Nyquist_David R.Sky_Pluck_C:\Program Files\Audacity\plug-ins\pluck.ny` · window "Pluck" 425×218 · [screenshot](../evidence/dialogs/img/21.png)

| Field | Control | Default | Range / options | Units |
|---|---|---|---|---|
| Pluck MIDI pitch: | text field + slider | 60 | 1 … 120 (exact: slider ends) |  |
| Fade-out type: | dropdown | Abrupt | Abrupt, Gradual |  |

Buttons: Presets & settings, Preview, Cancel, Generate. 1 custom-drawn area(s).

### Rhythm Track

`Generate > Rhythm Track...` · command `Effect_Nyquist_Dominic Mazzoni, David R. Sky and Steve Daulton_Rhythm Track_C:\Program Files\Audacity\plug-ins\rhythmtrack.ny` · window "Rhythm Track" 607×442 · [screenshot](../evidence/dialogs/img/22.png)

| Field | Control | Default | Range / options | Units |
|---|---|---|---|---|
| Tempo (bpm): | text field + slider | 120.0 | 30 … 300 (exact: slider ends) |  |
| Beats per bar: | text field + slider | 4 | 1 … 20 (exact: slider ends) |  |
| Swing amount: | text field | 0.000 | 1") … 0 (declared by the plug-in) | +/- 1 |
| Number of bars: | text field | 16 | - … 1000 (declared by the plug-in) | 1 - 1000 bars |
| Beat sound: | dropdown | Metronome Tick | Metronome Tick, Ping (short), Ping (long), Cowbell, Resonant Noise, Noise Click, Drip (short), Drip (long) |  |
| MIDI pitch of strong beat: | text field | 84 | - … 116") (declared by the plug-in) | 18 - 116 |
| MIDI pitch of weak beat: | text field | 80 | - … 116") (declared by the plug-in) | 18 - 116 |

Buttons: Presets & settings, Preview, Cancel, Generate. 2 custom-drawn area(s).

### Risset Drum

`Generate > Risset Drum...` · command `Effect_Nyquist_Steven Jones_Risset Drum_C:\Program Files\Audacity\plug-ins\rissetdrum.ny` · window "Risset Drum" 471×317 · [screenshot](../evidence/dialogs/img/23.png)

| Field | Control | Default | Range / options | Units |
|---|---|---|---|---|
| Frequency (Hz): | text field + slider | 100.0 | 50 … 2000 (exact: slider ends) |  |
| Decay (seconds): | text field + slider | 2.00 | 0.1 … 60 (exact: slider ends) |  |
| Center frequency of noise (Hz): | text field + slider | 500.0 | 100 … 5000 (exact: slider ends) |  |
| Width of noise band (Hz): | text field + slider | 400.0 | 10 … 1000 (exact: slider ends) |  |
| Amount of noise in mix (percent): | text field + slider | 25.0 | 0 … 100 (exact: slider ends) |  |
| Amplitude (0 - 1): | text field + slider | 0.800 | 0 … 1 (exact: slider ends) |  |

Buttons: Presets & settings, Preview, Cancel, Generate.

### Silence

`Generate > Silence...` · command `Effect_Audacity_Audacity_Silence_Built-in Effect: Silence` · window "Silence" 328×205 · [screenshot](../evidence/dialogs/img/24.png)


Buttons: Presets & settings, Preview, Cancel, Generate. 1 custom-drawn area(s).

### Tone

`Generate > Tone...` · command `Effect_Audacity_Audacity_Tone_Built-in Effect: Tone` · window "Tone" 366×237 · [screenshot](../evidence/dialogs/img/25.png)

| Field | Control | Default | Range / options | Units |
|---|---|---|---|---|
| Waveform: | dropdown | Sine | Sine, Square, Sawtooth, Square, no alias, Triangle |  |
| Frequency (Hz): | text field | 440 | 1 … 22050 (exact: typed values) |  |
| Amplitude (0-1): | text field | 0.8 | 0 … 1 (exact: typed values) |  |

Buttons: Presets & settings, Preview, Cancel, Generate. 1 custom-drawn area(s).


## Effect

### Plugin Manager

`Effect > Plugin Manager` · command `ManageEffects` · window "Manage Plugins" 872×445 · [screenshot](../evidence/dialogs/img/26.png)

| Field | Control | Default | Range / options | Units |
|---|---|---|---|---|
| Show: | dropdown | All | All, Disabled, Enabled | Type: |
| (no label) | dropdown | All | All, Native Audacity, LADSPA, LV2, Nyquist, VST, VST3, Vamp | Category: |
| (no label) | dropdown | Effect | All, Generator, Effect, Analyzer, Tool | Search: |
| (no label) | text field |  |  |  |

Buttons: Rescan, Get more effects..., OK, Cancel. 2 custom-drawn area(s).

### Amplify

`Effect > Volume and Compression > Amplify...` · command `Effect_Audacity_Audacity_Amplify_Built-in Effect: Amplify` · window "Amplify" 266×240 · [screenshot](../evidence/dialogs/img/27.png)

| Field | Control | Default | Range / options | Units |
|---|---|---|---|---|
| Amplification (dB): | text field + slider | 6.021 | −50 … 50 (exact: slider ends) |  |
| New Peak Amplitude (dB): | text field | 0.0 | −56.0204 … −0.0001 (exact: typed values) |  |
| Allow clipping | checkbox | off |  |  |

Buttons: Presets & settings, Preview, Cancel, Apply.

### Auto Duck

`Effect > Volume and Compression > Auto Duck...` · command `Effect_Audacity_Audacity_Auto Duck_Built-in Effect: Auto Duck` · window "Message" 572×132 · [screenshot](../evidence/dialogs/img/28.png)


Buttons: OK.

### Compressor

`Effect > Volume and Compression > Compressor...` · command `Effect_Audacity_Audacity_Compressor_Built-in Effect: Compressor` · window "Compressor" 553×355 · [screenshot](../evidence/dialogs/img/29.png)

| Field | Control | Default | Range / options | Units |
|---|---|---|---|---|
| Compression curve: Threshold (dB) | text field + slider | -10.0 | −60 … 0 (exact: slider ends) |  |
| Compression curve: Make-up gain (dB) | text field + slider | 0.0 | −30 … 30 (exact: slider ends) |  |
| Compression curve: Knee width (dB) | text field + slider | 5.0 | 0 … 30 (exact: slider ends) |  |
| Compression curve: Ratio: | text field + slider | 10.0 | 1 … 100 (exact: slider ends) |  |
| Smoothing: Lookahead (ms) | text field + slider | 1.0 | 0 … 1000 (exact: slider ends) |  |
| Smoothing: Attack (ms) | text field + slider | 30.0 | 0 … 200 (exact: slider ends) |  |
| Smoothing: Release (ms) | text field + slider | 150.0 | 0 … 1000 (exact: slider ends) |  |

Buttons: Presets & settings, Preview, Cancel, Apply. 3 custom-drawn area(s).

### Limiter

`Effect > Volume and Compression > Limiter...` · command `Effect_Audacity_Audacity_Limiter_Built-in Effect: Limiter` · window "Limiter" 326×301 · [screenshot](../evidence/dialogs/img/30.png)

| Field | Control | Default | Range / options | Units |
|---|---|---|---|---|
| Compression curve: Threshold (dB) | text field + slider | -5.0 | −30 … 0 (exact: slider ends) |  |
| Compression curve: Make-up target (dB) | text field + slider | -1.0 | −30 … 0 (exact: slider ends) |  |
| Compression curve: Knee width (dB) | text field + slider | 2.0 | 0 … 10 (exact: slider ends) |  |
| Smoothing: Lookahead (ms) | text field + slider | 1.0 | 0 … 50 (exact: slider ends) |  |
| Smoothing: Release (ms) | text field + slider | 20.0 | 0 … 1000 (exact: slider ends) |  |

Buttons: Presets & settings, Preview, Cancel, Apply.

### Loudness Normalization

`Effect > Volume and Compression > Loudness Normalization...` · command `Effect_Audacity_Audacity_Loudness Normalization_Built-in Effect: Loudness Normalization` · window "Loudness Normalization" 381×205 · [screenshot](../evidence/dialogs/img/31.png)

| Field | Control | Default | Range / options | Units |
|---|---|---|---|---|
| Normalize | dropdown | perceived loudness | perceived loudness, RMS | to |
| (no label) | text field | -23.0 | −145 … 0 (exact: typed values) | LUFS |
| Normalize stereo channels independently | checkbox | off |  |  |
| Treat mono as dual-mono (recommended) | checkbox | on |  |  |

Buttons: Presets & settings, Preview, Cancel, Apply.

### Normalize

`Effect > Volume and Compression > Normalize...` · command `Effect_Audacity_Audacity_Normalize_Built-in Effect: Normalize` · window "Normalize" 296×205 · [screenshot](../evidence/dialogs/img/32.png)

| Field | Control | Default | Range / options | Units |
|---|---|---|---|---|
| Remove DC offset (center on 0.0 vertically) | checkbox | on |  |  |
| Normalize peak amplitude to    | checkbox | on |  |  |
| (no label) | text field | -1.0 | −145 … 0 (exact: typed values) | dB |
| Normalize stereo channels independently | checkbox | off |  |  |

Buttons: Presets & settings, Preview, Cancel, Apply.

### Adjustable Fade

`Effect > Fading > Adjustable Fade...` · command `Effect_Nyquist_Steve Daulton_Adjustable Fade_C:\Program Files\Audacity\plug-ins\adjustable-fade.ny` · window "Adjustable Fade" 501×317 · [screenshot](../evidence/dialogs/img/33.png)

| Field | Control | Default | Range / options | Units |
|---|---|---|---|---|
| Fade Type: | dropdown | Fade Up | Fade Up, Fade Down, S-Curve Up, S-Curve Down |  |
| Mid-fade Adjust (%): | text field + slider | 0.0 | −100 … 100 (exact: slider ends) |  |
| Start/End as: | dropdown | % of Original | % of Original, dB Gain |  |
| Start (or end): | text field | 0.0 | 0 … nil (declared by the plug-in) |  |
| End (or start): | text field | 100.0 | 100 … nil (declared by the plug-in) |  |
| Handy Presets (override controls): | dropdown | None Selected | None Selected, Linear In, Linear Out, Exponential In, Exponential Out, Logarithmic In, Logarithmic Out, Rounded In, Rounded Out, Cosine In, Cosine Out, S-Curve In, S-Curve Out |  |

Buttons: Presets & settings, Preview, Cancel, Apply.

### Crossfade Tracks

`Effect > Fading > Crossfade Tracks...` · command `Effect_Nyquist_Steve Daulton_Crossfade Tracks_C:\Program Files\Audacity\plug-ins\crossfadetracks.ny` · window "Crossfade Tracks" 401×218 · [screenshot](../evidence/dialogs/img/34.png)

| Field | Control | Default | Range / options | Units |
|---|---|---|---|---|
| Fade TYPE: | dropdown | Constant Gain | Constant Gain, Constant Power 1, Constant Power 2, Custom Curve |  |
| Custom curve: | text field + slider | 0.000 | 0 … 1 (exact: slider ends) |  |
| Fade direction: | dropdown | Automatic | Automatic, Alternating Out / In, Alternating In / Out |  |

Buttons: Presets & settings, Preview, Cancel, Apply.

### Change Pitch

`Effect > Pitch and Tempo > Change Pitch...` · command `Effect_Audacity_Audacity_Change Pitch_Built-in Effect: Change Pitch` · window "" ?×? · [screenshot](../evidence/dialogs/img/35.png)

### Change Speed and Pitch

`Effect > Pitch and Tempo > Change Speed and Pitch...` · command `Effect_Audacity_Audacity_Change Speed and Pitch_Built-in Effect: Change Speed and Pitch` · window "Change Speed and Pitch" 410×301 · [screenshot](../evidence/dialogs/img/36.png)

| Field | Control | Default | Range / options | Units |
|---|---|---|---|---|
| Speed Multiplier: | text field | 1.000 | (not checked while typing (may be checked on Apply)) | Percent Change: |
| (no label) | text field + slider | 0.000 | −99 … 400.037 (exact: slider ends) |  |
| from | dropdown | 33⅓ | 33⅓, 45, 78, n/a | to |
| (no label) | dropdown | 33⅓ | 33⅓, 45, 78, n/a |  |

Buttons: Presets & settings, Preview, Cancel, Apply. 2 custom-drawn area(s).

### Change Tempo

`Effect > Pitch and Tempo > Change Tempo...` · command `Effect_Audacity_Audacity_Change Tempo_Built-in Effect: Change Tempo` · window "Change Tempo" 274×325 · [screenshot](../evidence/dialogs/img/37.png)

| Field | Control | Default | Range / options | Units |
|---|---|---|---|---|
| Percent Change: | text field + slider | 0.000 | −95 … 400.037 (exact: slider ends) |  |
| Beats per minute: from | text field |  |  | to |
| Beats per minute | text field |  |  |  |
| Length (seconds): from | text field | 3.00 |  | to (disabled) |
| Length (seconds) | text field | 3.00 | (not checked while typing (may be checked on Apply)) |  |
| Use high quality stretching (slow) | checkbox | off |  |  |

Buttons: Presets & settings, Preview, Cancel, Apply.

### Paulstretch

`Effect > Pitch and Tempo > Paulstretch...` · command `Effect_Audacity_Audacity_Paulstretch_Built-in Effect: Paulstretch` · window "Paulstretch" 266×205 · [screenshot](../evidence/dialogs/img/38.png)

| Field | Control | Default | Range / options | Units |
|---|---|---|---|---|
| Stretch Factor: | text field | 10.0 | 1 … no limit found (accepted 999999999) (exact: typed values) |  |
| Time Resolution (seconds): | text field | 0.25 | 0.01 … no limit found (accepted 999999999) (exact: typed values) |  |

Buttons: Presets & settings, Preview, Cancel, Apply.

### Sliding Stretch

`Effect > Pitch and Tempo > Sliding Stretch...` · command `Effect_Audacity_Audacity_Sliding Stretch_Built-in Effect: Sliding Stretch` · window "Sliding Stretch" 486×305 · [screenshot](../evidence/dialogs/img/39.png)

| Field | Control | Default | Range / options | Units |
|---|---|---|---|---|
| Initial Tempo Change (%) | text field + slider | 0 | −90 … 500 (exact: slider ends) |  |
| Final Tempo Change (%) | text field + slider | 0 | −90 … 500 (exact: slider ends) |  |
| Initial Pitch Shift: (semitones) [-12 to 12]: | text field | 0 | −12 … 12 (exact: typed values) |  |
| Initial Pitch Shift: (%) [-50 to 100]: | text field | 0 | −50 … 100 (exact: typed values) |  |
| Final Pitch Shift: (semitones) [-12 to 12]: | text field | 0 | −12 … 12 (exact: typed values) |  |
| Final Pitch Shift: (%) [-50 to 100]: | text field | 0 | −50 … 100 (exact: typed values) |  |

Buttons: Presets & settings, Preview, Cancel, Apply.

### Bass and Treble

`Effect > EQ and Filters > Bass and Treble...` · command `Effect_Audacity_Audacity_Bass and Treble_Built-in Effect: Bass and Treble` · window "Bass and Treble" 296×298 · [screenshot](../evidence/dialogs/img/40.png)

| Field | Control | Default | Range / options | Units |
|---|---|---|---|---|
| Tone controls: Bass (dB): | text field + slider | 0.0 | −30 … 30 (exact: slider ends) |  |
| Tone controls: Treble (dB): | text field + slider | 0.0 | −30 … 30 (exact: slider ends) |  |
| Output: Volume (dB): | text field + slider | 0.0 | −30 … 30 (exact: slider ends) |  |
| Output: Link Volume control to Tone controls | checkbox | off |  |  |

Buttons: Presets & settings, Preview, Cancel, Apply.

### Filter Curve EQ

`Effect > EQ and Filters > Filter Curve EQ...` · command `Effect_Audacity_Audacity_Filter Curve_Built-in Effect: Filter Curve` · window "Filter Curve EQ" 903×520 · [screenshot](../evidence/dialogs/img/41.png)

| Field | Control | Default | Range / options | Units |
|---|---|---|---|---|
| + dB | slider | 30 | steps 0 … 60 |  |
| (no label) | slider | -100 | steps -120 … -10 |  |
| Linear Frequency Scale | checkbox | off |  |  |
| Show grid lines | checkbox | on |  |  |

Buttons: Presets & settings, Flatten, Invert, Preview, Cancel, Apply. 3 custom-drawn area(s).

### Graphic EQ

`Effect > EQ and Filters > Graphic EQ...` · command `Effect_Audacity_Audacity_Graphic EQ_Built-in Effect: Graphic EQ` · window "Graphic EQ" 914×486 · [screenshot](../evidence/dialogs/img/42.png)

| Field | Control | Default | Range / options | Units |
|---|---|---|---|---|
| 20 | slider | 0 | steps -20 … 20 |  |
| 25 | slider | 0 | steps -20 … 20 |  |
| 31 | slider | 0 | steps -20 … 20 |  |
| 40 | slider | 0 | steps -20 … 20 |  |
| 50 | slider | 0 | steps -20 … 20 |  |
| 63 | slider | 0 | steps -20 … 20 |  |
| 80 | slider | 0 | steps -20 … 20 |  |
| 100 | slider | 0 | steps -20 … 20 |  |
| 125 | slider | 0 | steps -20 … 20 |  |
| 160 | slider | 0 | steps -20 … 20 |  |
| 200 | slider | 0 | steps -20 … 20 |  |
| 250 | slider | 0 | steps -20 … 20 |  |
| 315 | slider | 0 | steps -20 … 20 |  |
| 400 | slider | 0 | steps -20 … 20 |  |
| 500 | slider | 0 | steps -20 … 20 |  |
| 630 | slider | 0 | steps -20 … 20 |  |
| 800 | slider | 0 | steps -20 … 20 |  |
| 1k | slider | 0 | steps -20 … 20 |  |
| 1.25k | slider | 0 | steps -20 … 20 |  |
| 1.6k | slider | 0 | steps -20 … 20 |  |
| 2k | slider | 0 | steps -20 … 20 |  |
| 2.5k | slider | 0 | steps -20 … 20 |  |
| 3.15k | slider | 0 | steps -20 … 20 |  |
| 4k | slider | 0 | steps -20 … 20 |  |
| 5k | slider | 0 | steps -20 … 20 |  |
| 6.3k | slider | 0 | steps -20 … 20 |  |
| 8k | slider | 0 | steps -20 … 20 |  |
| 10k | slider | 0 | steps -20 … 20 |  |
| 12.5k | slider | 0 | steps -20 … 20 |  |
| 16k | slider | 0 | steps -20 … 20 |  |
| 20k | slider | 0 | steps -20 … 20 |  |

Buttons: Presets & settings, Flatten, Invert, Preview, Cancel, Apply.

### High-Pass Filter

`Effect > EQ and Filters > High-Pass Filter...` · command `Effect_Nyquist_Dominic Mazzoni_High-Pass Filter_C:\Program Files\Audacity\plug-ins\highpass.ny` · window "High-Pass Filter" 377×205 · [screenshot](../evidence/dialogs/img/43.png)

| Field | Control | Default | Range / options | Units |
|---|---|---|---|---|
| Frequency (Hz): | text field | 1000.0 | 1000 … 0 (declared by the plug-in) |  |
| Roll-off (dB per octave): | dropdown | 6 dB | 6 dB, 12 dB, 24 dB, 36 dB, 48 dB |  |

Buttons: Presets & settings, Preview, Cancel, Apply.

### Low-Pass Filter

`Effect > EQ and Filters > Low-Pass Filter...` · command `Effect_Nyquist_Dominic Mazzoni_Low-Pass Filter_C:\Program Files\Audacity\plug-ins\lowpass.ny` · window "Low-Pass Filter" 377×205 · [screenshot](../evidence/dialogs/img/44.png)

| Field | Control | Default | Range / options | Units |
|---|---|---|---|---|
| Frequency (Hz): | text field | 1000.0 | 1000 … 0 (declared by the plug-in) |  |
| Roll-off (dB per octave): | dropdown | 6 dB | 6 dB, 12 dB, 24 dB, 36 dB, 48 dB |  |

Buttons: Presets & settings, Preview, Cancel, Apply.

### Notch Filter

`Effect > EQ and Filters > Notch Filter...` · command `Effect_Nyquist_Steve Daulton and Bill Wharrie_Notch Filter_C:\Program Files\Audacity\plug-ins\notch.ny` · window "Notch Filter" 386×205 · [screenshot](../evidence/dialogs/img/45.png)

| Field | Control | Default | Range / options | Units |
|---|---|---|---|---|
| Frequency (Hz): | text field | 60.0 | 60 … 0 (declared by the plug-in) |  |
| Q (higher value reduces width): | text field | 1.0 | 1 … 0.1 (declared by the plug-in) |  |

Buttons: Presets & settings, Preview, Cancel, Apply.

### Shelf Filter

`Effect > EQ and Filters > Shelf Filter...` · command `Effect_Nyquist_Steve Daulton_Shelf Filter_C:\Program Files\Audacity\plug-ins\ShelfFilter.ny` · window "Shelf Filter" 406×218 · [screenshot](../evidence/dialogs/img/46.png)

| Field | Control | Default | Range / options | Units |
|---|---|---|---|---|
| Filter type: | dropdown | Low-shelf | Low-shelf, High-shelf |  |
| Frequency (Hz): | text field + slider | 1000 | 10 … 10000 (exact: slider ends) |  |
| Amount (dB): | text field + slider | -6 | −72 … 72 (exact: slider ends) |  |

Buttons: Presets & settings, Preview, Cancel, Apply.

### Click Removal

`Effect > Noise Removal and Repair > Click Removal...` · command `Effect_Audacity_Audacity_Click Removal_Built-in Effect: Click Removal` · window "Click Removal" 513×205 · [screenshot](../evidence/dialogs/img/47.png)

| Field | Control | Default | Range / options | Units |
|---|---|---|---|---|
| Threshold (lower is more sensitive): | text field + slider | 200 | 0 … 900 (exact: slider ends) |  |
| Max Spike Width (higher is more sensitive): | text field + slider | 20 | 0 … 40 (exact: slider ends) |  |

Buttons: Presets & settings, Preview, Cancel, Apply.

### Clip Fix

`Effect > Noise Removal and Repair > Clip Fix...` · command `Effect_Nyquist_Benjamin Schwartz and Steve Daulton_Clip Fix_C:\Program Files\Audacity\plug-ins\clipfix.ny` · window "Clip Fix" 559×205 · [screenshot](../evidence/dialogs/img/48.png)

| Field | Control | Default | Range / options | Units |
|---|---|---|---|---|
| Threshold of Clipping (%): | text field + slider | 95.0 | 0 … 100 (exact: slider ends) |  |
| Reduce amplitude to allow for restored peaks (dB): | text field + slider | -9.00 | −30 … 0 (exact: slider ends) |  |

Buttons: Presets & settings, Preview, Cancel, Apply.

### Noise Gate

`Effect > Noise Removal and Repair > Noise Gate...` · command `Effect_Nyquist_Steve Daulton_Noise Gate_C:\Program Files\Audacity\plug-ins\noisegate.ny` · window "Noise Gate" 480×383 · [screenshot](../evidence/dialogs/img/49.png)

| Field | Control | Default | Range / options | Units |
|---|---|---|---|---|
| Select Function: | dropdown | Gate | Gate, Analyze Noise Level |  |
| Stereo Linking: | dropdown | Link Stereo Tracks | Link Stereo Tracks, Don't Link Stereo |  |
| Gate threshold (dB): | text field + slider | -40.00 | −96 … −6 (exact: slider ends) |  |
| Gate frequencies above (kHz): | text field + slider | 0.00 | 0 … 10 (exact: slider ends) |  |
| Level reduction (dB): | text field + slider | -24.0 | −100 … 0 (exact: slider ends) |  |
| Attack (ms): | text field + slider | 10.0 | 1 … 1000 (exact: slider ends) |  |
| Hold (ms): | text field + slider | 50.0 | 0 … 2000 (exact: slider ends) |  |
| Decay (ms): | text field + slider | 100.0 | 10 … 4000 (exact: slider ends) |  |

Buttons: Presets & settings, Preview, Cancel, Apply.

### Noise Reduction

`Effect > Noise Removal and Repair > Noise Reduction...` · command `Effect_Audacity_Audacity_Noise Reduction_Built-in Effect: Noise Reduction` · window "Noise Reduction" 489×404 · [screenshot](../evidence/dialogs/img/50.png)

| Field | Control | Default | Range / options | Units |
|---|---|---|---|---|
| Step 2: Noise reduction (dB): | text field + slider | 6 | 0 … 48 (exact: slider ends) |  |
| Step 2: Sensitivity: | text field + slider | 6.00 | 0.01 … 24 (exact: slider ends) |  |
| Step 2: Frequency smoothing (bands): | text field + slider | 6 | 0 … 12 (exact: slider ends) |  |
| Step 2: Reduce | radio button | on |  |  |
| Step 2: Residue | radio button | off |  |  |

Buttons: Get Noise Profile, OK, Cancel, Help, Preview.

### Delay

`Effect > Delay and Reverb > Delay...` · command `Effect_Nyquist_Steve Daulton_Delay_C:\Program Files\Audacity\plug-ins\delay.ny` · window "Delay" 509×350 · [screenshot](../evidence/dialogs/img/51.png)

| Field | Control | Default | Range / options | Units |
|---|---|---|---|---|
| Delay type: | dropdown | Regular | Regular, Bouncing Ball, Reverse Bouncing Ball |  |
| Delay level per echo (dB): | text field + slider | -6.00 | −30 … 1 (exact: slider ends) |  |
| Delay time (seconds): | text field + slider | 0.300 | 0 … 5 (exact: slider ends) |  |
| Pitch change effect: | dropdown | Pitch/Tempo | Pitch/Tempo, Low-quality Pitch Shift, High-quality Pitch Shift |  |
| Pitch change per echo (semitones): | text field + slider | 0.000 | −2 … 2 (exact: slider ends) |  |
| Number of echoes: | text field + slider | 5 | 1 … 30 (exact: slider ends) |  |
| Allow duration to change: | dropdown | Yes | Yes, No |  |

Buttons: Presets & settings, Preview, Cancel, Apply.

### Echo

`Effect > Delay and Reverb > Echo...` · command `Effect_Audacity_Audacity_Echo_Built-in Effect: Echo` · window "Echo" 266×205 · [screenshot](../evidence/dialogs/img/52.png)

| Field | Control | Default | Range / options | Units |
|---|---|---|---|---|
| Delay time (seconds): | text field | 1 | (not checked while typing (may be checked on Apply)) |  |
| Decay factor: | text field | 0.5 | (not checked while typing (may be checked on Apply)) |  |

Buttons: Presets & settings, Preview, Cancel, Apply.

### Reverb

`Effect > Delay and Reverb > Reverb...` · command `Effect_Audacity_Audacity_Reverb_Built-in Effect: Reverb` · window "" ?×? · [screenshot](../evidence/dialogs/img/53.png)

### Distortion

`Effect > Distortion and Modulation > Distortion...` · command `Effect_Audacity_Audacity_Distortion_Built-in Effect: Distortion` · window "Distortion" 486×382 · [screenshot](../evidence/dialogs/img/54.png)

| Field | Control | Default | Range / options | Units |
|---|---|---|---|---|
| Distortion type: | dropdown | Hard Clipping | Hard Clipping, Soft Clipping, Soft Overdrive, Medium Overdrive, Hard Overdrive, Cubic Curve (odd harmonics), Even Harmonics, Expand and Compress, Leveller, Rectifier Distortion, Hard Limiter 1413 |  |
| DC blocking filter | checkbox | off |  |  (disabled) |
| Threshold controls: Clipping level (-100 to 0 dB): | text field + slider | -6.00 | −100 … 0 (exact: slider ends) |  |
| Threshold controls: Noise Floor (Not Used): | text field + slider | -70.00 | −80 … −20 |  (disabled) |
| Parameter controls: Drive (0 to 100): | text field + slider | 50.00 | 0 … 100 (exact: slider ends) |  |
| Parameter controls: Make-up Gain (0 to 100): | text field + slider | 50.00 | 0 … 100 (exact: slider ends) |  |
| Parameter controls: Number of repeats (Not Used): | text field + slider | 1 | 0 … 5 |  (disabled) |

Buttons: Presets & settings, Preview, Cancel, Apply.

### Phaser

`Effect > Distortion and Modulation > Phaser...` · command `Effect_Audacity_Audacity_Phaser_Built-in Effect: Phaser` · window "Phaser" 356×341 · [screenshot](../evidence/dialogs/img/55.png)

| Field | Control | Default | Range / options | Units |
|---|---|---|---|---|
| Stages: | text field + slider | 2 | 2 … 24 (exact: slider ends) |  |
| Dry/Wet: | text field + slider | 128 | 0 … 255 (exact: slider ends) |  |
| LFO Frequency (Hz): | text field + slider | 0.4 | 0.001 … 4 (exact: slider ends) |  |
| LFO Start Phase (deg.): | text field + slider | 0.0 | 0 … 360 (exact: slider ends) |  |
| Depth: | text field + slider | 100 | 0 … 255 (exact: slider ends) |  |
| Feedback (%): | text field + slider | 0 | −100 … 100 (exact: slider ends) |  |
| Output gain (dB): | text field + slider | -6.0 | −30 … 30 (exact: slider ends) |  |

Buttons: Presets & settings, Preview, Cancel, Apply.

### Tremolo

`Effect > Distortion and Modulation > Tremolo...` · command `Effect_Nyquist_Steve Daulton_Tremolo_C:\Program Files\Audacity\plug-ins\tremolo.ny` · window "Tremolo" 453×251 · [screenshot](../evidence/dialogs/img/56.png)

| Field | Control | Default | Range / options | Units |
|---|---|---|---|---|
| Waveform type: | dropdown | Sine | Sine, Triangle, Sawtooth, Inverse Sawtooth, Square |  |
| Starting phase (degrees): | text field + slider | 0 | −180 … 180 (exact: slider ends) |  |
| Wet level (percent): | text field + slider | 40 | 1 … 100 (exact: slider ends) |  |
| Frequency (Hz): | text field | 4.0 | 4 … 0.001 (declared by the plug-in) |  |

Buttons: Presets & settings, Preview, Cancel, Apply.

### Vocoder

`Effect > Distortion and Modulation > Vocoder...` · command `Effect_Nyquist_Edgar-RFT and Steve Daulton_Vocoder_C:\Program Files\Audacity\plug-ins\vocoder.ny` · window "Vocoder" 525×350 · [screenshot](../evidence/dialogs/img/57.png)

| Field | Control | Default | Range / options | Units |
|---|---|---|---|---|
| Distance: (1 to 120, default = 20): | text field + slider | 20.0 | 1 … 120 (exact: slider ends) |  |
| Output choice: | dropdown | Both Channels | Both Channels, Right Only |  |
| Number of vocoder bands: | text field + slider | 40 | 10 … 240 (exact: slider ends) |  |
| Amplitude of carrier wave (percent): | text field + slider | 100.0 | 0 … 100 (exact: slider ends) |  |
| Amplitude of white noise (percent): | text field + slider | 0.0 | 0 … 100 (exact: slider ends) |  |
| Amplitude of Radar Needles (percent): | text field + slider | 0.0 | 0 … 100 (exact: slider ends) |  |
| Frequency of Radar Needles (Hz): | text field + slider | 30.00 | 1 … 100 (exact: slider ends) |  |

Buttons: Presets & settings, Preview, Cancel, Apply.

### Wahwah

`Effect > Distortion and Modulation > Wahwah...` · command `Effect_Audacity_Audacity_Wahwah_Built-in Effect: Wahwah` · window "Wahwah" 360×308 · [screenshot](../evidence/dialogs/img/58.png)

| Field | Control | Default | Range / options | Units |
|---|---|---|---|---|
| LFO Frequency (Hz): | text field + slider | 1.5 | 0.1 … 4 (exact: slider ends) |  |
| LFO Start Phase (deg.): | text field + slider | 0.0 | 0 … 360 (exact: slider ends) |  |
| Depth (%): | text field + slider | 70 | 0 … 100 (exact: slider ends) |  |
| Resonance: | text field + slider | 2.5 | 0.1 … 10 (exact: slider ends) |  |
| Wah Frequency Offset (%): | text field + slider | 30 | 0 … 100 (exact: slider ends) |  |
| Output gain (dB): | text field + slider | -6.0 | −30 … 30 (exact: slider ends) |  |

Buttons: Presets & settings, Preview, Cancel, Apply.

### Repeat

`Effect > Special > Repeat...` · command `Effect_Audacity_Audacity_Repeat_Built-in Effect: Repeat` · window "Repeat" 266×205 · [screenshot](../evidence/dialogs/img/59.png)

| Field | Control | Default | Range / options | Units |
|---|---|---|---|---|
| Number of repeats to add: | text field | 1 | 1 … no limit found (accepted 999999999) (exact: typed values) |  |

Buttons: Presets & settings, Preview, Cancel, Apply.

### Truncate Silence

`Effect > Special > Truncate Silence...` · command `Effect_Audacity_Audacity_Truncate Silence_Built-in Effect: Truncate Silence` · window "Truncate Silence" 277×364 · [screenshot](../evidence/dialogs/img/60.png)

| Field | Control | Default | Range / options | Units |
|---|---|---|---|---|
| Detect Silence: Threshold: | text field | -20 | −80 … −20 (exact: typed values) | dB |
| Detect Silence: Duration: | text field | 0.5 | 0.1 … 10000 (exact: typed values) | seconds |
| Action | dropdown | Truncate Detected Silence | Truncate Detected Silence, Compress Excess Silence |  |
| Action: Truncate to: | text field | 0.5 | 0 … 10000 (exact: typed values) | seconds |
| Action: Compress to: | text field | 50 |  | % (disabled) |
| Action: Truncate tracks independently | checkbox | off |  |  |

Buttons: Presets & settings, Preview, Cancel, Apply.

### Spectral Edit Parametric EQ

`Effect > Spectral Tools > Spectral Edit Parametric EQ...` · command `Effect_Nyquist_Paul Licameli_Spectral Edit Parametric EQ_C:\Program Files\Audacity\plug-ins\SpectralEditParametricEQ.ny` · window "Message" 366×140 · [screenshot](../evidence/dialogs/img/61.png)


Buttons: OK.

### Spectral Edit Shelves

`Effect > Spectral Tools > Spectral Edit Shelves...` · command `Effect_Nyquist_Paul Licameli_Spectral Edit Shelves_C:\Program Files\Audacity\plug-ins\SpectralEditShelves.ny` · window "Message" 366×140 · [screenshot](../evidence/dialogs/img/62.png)


Buttons: OK.

### Classic Filters

`Effect > Legacy > Classic Filters...` · command `Effect_Audacity_Audacity_Classic Filters_Built-in Effect: Classic Filters` · window "Classic Filters" 726×453 · [screenshot](../evidence/dialogs/img/63.png)

| Field | Control | Default | Range / options | Units |
|---|---|---|---|---|
| + dB | slider | 0 | steps 0 … 20 |  |
| (no label) | slider | -100 | steps -120 … -10 |  |
| Filter Type: | dropdown | Butterworth | Butterworth, Chebyshev Type I, Chebyshev Type II | Order: |
| (no label) | dropdown | 1 | 1, 2, 3, 4, 5, 6, 7, 8, 9, 10 | Passband Ripple: |
| (no label) | text field | 1.0 | 1 … 22049 (exact: typed values) | dB (disabled) |
| Subtype: | dropdown | Lowpass | Lowpass, Highpass | Cutoff: |
| (no label) | text field | 1000.0 | 1 … 22049 (exact: typed values) | Hz |
| Minimum Stopband Attenuation: | text field | 30.0 |  | dB (disabled) |

Buttons: Presets & settings, Preview, Cancel, Apply. 3 custom-drawn area(s).

### Legacy Compressor

`Effect > Legacy > Legacy Compressor...` · command `Effect_Audacity_Audacity_Legacy Compressor_Built-in Effect: Legacy Compressor` · window "Legacy Compressor" 436×537 · [screenshot](../evidence/dialogs/img/64.png)

| Field | Control | Default | Range / options | Units |
|---|---|---|---|---|
| Threshold: | slider | -12 | steps -60 … -1 | -12 dB |
| Noise Floor: | slider | -8 | steps -16 … -4 | -40 dB |
| Ratio: | slider | 20 | steps 11 … 100 | 2:1 |
| Attack Time: | slider | 20 | steps 10 … 500 | 0.20 secs |
| Release Time: | slider | 10 | steps 10 … 300 | 1.0 secs |
| Make-up gain for 0 dB after compressing | checkbox | on |  |  |
| Compress based on Peaks | checkbox | off |  |  |

Buttons: Presets & settings, Preview, Cancel, Apply. 1 custom-drawn area(s).

### Legacy Limiter

`Effect > Legacy > Legacy Limiter...` · command `Effect_Nyquist_Steve Daulton_Legacy Limiter_C:\Program Files\Audacity\plug-ins\legacy-limiter.ny` · window "Legacy Limiter" 435×333 · [screenshot](../evidence/dialogs/img/65.png)

| Field | Control | Default | Range / options | Units |
|---|---|---|---|---|
| Type: | dropdown | Soft Limit | Soft Limit, Hard Limit, Soft Clip, Hard Clip |  |
| Input Gain (dB) mono/Left: | text field + slider | 0.00 | 0 … 10 (exact: slider ends) |  |
| Input Gain (dB) Right channel: | text field + slider | 0.00 | 0 … 10 (exact: slider ends) |  |
| Limit to (dB): | text field + slider | -3.00 | −10 … 0 (exact: slider ends) |  |
| Hold (ms): | text field + slider | 10.00 | 1 … 50 (exact: slider ends) |  |
| Apply Make-up Gain: | dropdown | No | No, Yes |  |

Buttons: Presets & settings, Preview, Cancel, Apply.


## Analyze

### Plugin Manager

`Analyze > Plugin Manager` · command `ManageAnalyzers` · window "Manage Plugins" 872×445 · [screenshot](../evidence/dialogs/img/66.png)

| Field | Control | Default | Range / options | Units |
|---|---|---|---|---|
| Show: | dropdown | All | All, Disabled, Enabled | Type: |
| (no label) | dropdown | All | All, Native Audacity, LADSPA, LV2, Nyquist, VST, VST3, Vamp | Category: |
| (no label) | dropdown | Analyzer | All, Generator, Effect, Analyzer, Tool | Search: |
| (no label) | text field |  |  |  |

Buttons: Rescan, Get more effects..., OK, Cancel. 2 custom-drawn area(s).

### Contrast

`Analyze > Contrast...` · command `ContrastAnalyser` · window "Contrast Analysis (WCAG 2 compliance)" 646×333 · [screenshot](../evidence/dialogs/img/67.png)

| Field | Control | Default | Range / options | Units |
|---|---|---|---|---|
| Parameters | text field |  |  |  |
| Parameters | text field |  |  |  |
| Result: Contrast Result: | text field |  |  |  |
| Result: Difference: | text field |  |  |  |

Buttons: Measure selection, Reset, Export..., Close, Help. 4 custom-drawn area(s).

### Plot Spectrum

`Analyze > Plot Spectrum...` · command `PlotSpectrum` · window "Frequency Analysis" 496×560 · [screenshot](../evidence/dialogs/img/68.png)

| Field | Control | Default | Range / options | Units |
|---|---|---|---|---|
| (no label) | slider | 100 | steps 1 … 100 |  |
| Cursor: | text field |  |  | Peak: |
| (no label) | text field |  |  |  |
| Grids | checkbox | on |  |  |
| Algorithm: | dropdown | Spectrum | Spectrum, Standard Autocorrelation, Cuberoot Autocorrelation, Enhanced Autocorrelation, Cepstrum | Size: |
| (no label) | dropdown | 1024 | 128, 256, 512, 1024, 2048, 4096, 8192, 16384, 32768, 65536, 131072 |  |
| Function: | dropdown | Hann window | Rectangular window, Bartlett window, Hamming window, Hann window, Blackman window, Blackman-Harris window, Welch window, Gaussian(a=2.5) window, Gaussian(a=3.5) window, Gaussian(a=4.5) window | Axis: |
| (no label) | dropdown | Log frequency | Linear frequency, Log frequency |  |

Buttons: Export..., Replot..., Close, Help. 3 custom-drawn area(s).

### Beat Finder

`Analyze > Beat Finder...` · command `Effect_Nyquist_Audacity_Beat Finder_C:\Program Files\Audacity\plug-ins\beat.ny` · window "Beat Finder" 411×205 · [screenshot](../evidence/dialogs/img/69.png)

| Field | Control | Default | Range / options | Units |
|---|---|---|---|---|
| Threshold Percentage: | text field + slider | 65 | 5 … 100 (exact: slider ends) |  |

Buttons: Presets & settings, Cancel, Apply.

### Find Clipping

`Analyze > Find Clipping...` · command `Effect_Audacity_Audacity_Find Clipping_Built-in Effect: Find Clipping` · window "Find Clipping" 266×205 · [screenshot](../evidence/dialogs/img/70.png)

| Field | Control | Default | Range / options | Units |
|---|---|---|---|---|
| Start threshold (samples): | text field | 3 | (not checked while typing (may be checked on Apply)) |  |
| Stop threshold (samples): | text field | 3 | (not checked while typing (may be checked on Apply)) |  |

Buttons: Presets & settings, Cancel, Apply.

### Label Sounds

`Analyze > Label Sounds...` · command `Effect_Nyquist_Steve Daulton_Label Sounds_C:\Program Files\Audacity\plug-ins\label-sounds.ny` · window "Label Sounds" 586×383 · [screenshot](../evidence/dialogs/img/71.png)

| Field | Control | Default | Range / options | Units |
|---|---|---|---|---|
| Threshold level (dB): | text field + slider | -30.0 | −100 … 0 (exact: slider ends) |  |
| Threshold measurement: | dropdown | Peak level | Peak level, Average level, RMS level |  |
| Label type: | dropdown | Region around sounds | Point before sound, Point after sound, Region around sounds, Region between sounds |  |
| Label text: | text field | Sound ##1 |  |  |

Buttons: Presets & settings, Cancel, Apply. 4 custom-drawn area(s).


## Tools

### Plugin Manager

`Tools > Plugin Manager` · command `ManageTools` · window "Manage Plugins" 872×445 · [screenshot](../evidence/dialogs/img/72.png)

| Field | Control | Default | Range / options | Units |
|---|---|---|---|---|
| Show: | dropdown | All | All, Disabled, Enabled | Type: |
| (no label) | dropdown | All | All, Native Audacity, LADSPA, LV2, Nyquist, VST, VST3, Vamp | Category: |
| (no label) | dropdown | Tool | All, Generator, Effect, Analyzer, Tool | Search: |
| (no label) | text field |  |  |  |

Buttons: Rescan, Get more effects..., OK, Cancel. 2 custom-drawn area(s).

### Macro Manager

`Tools > Macro Manager` · command `ManageMacros` · window "Manage Macros" 800×400 · [screenshot](../evidence/dialogs/img/73.png)

| Field | Control | Default | Range / options | Units |
|---|---|---|---|---|
| Select Macro | list | 2 rows (Macro) | Fade Ends; MP3 Conversion |  |
| Edit Steps | list | 6 rows (Num, Command  , Parameters) |  01 \| Select \| Start="0" End="1";  02 \| Fade In \| Use_Preset="<Current Settings>";  03 \| Select \| Start="0" End="1" RelativeTo="ProjectEnd";  04 \| Fade Out \| Use_Preset="<Current Settings>";  05 \| Select \| Start="0" End="0";  06 \| - END - \|  |  |

Buttons: New, Remove, Rename..., Restore, Import..., Export..., Insert, Edit..., Delete, Move Up, Move Down, Save, Shrink, Project, Files..., Close, Help. 2 custom-drawn area(s).

### Palette

`Tools > Apply Macro > Palette...` · command `ApplyMacrosPalette` · window "Macros Palette" 282×400 · [screenshot](../evidence/dialogs/img/74.png)

| Field | Control | Default | Range / options | Units |
|---|---|---|---|---|
| Select Macro | list | 2 rows (Macro) | Fade Ends; MP3 Conversion |  |

Buttons: Project, Files..., Expand, Close, Help. 1 custom-drawn area(s).

### Run Benchmark

`Tools > Run Benchmark...` · command `Benchmark` · window "Benchmark" 532×438 · [screenshot](../evidence/dialogs/img/75.png)

| Field | Control | Default | Range / options | Units |
|---|---|---|---|---|
| Disk Block Size (KB): | text field | 64 | (no enabled commit button to watch) | Number of Edits: |
| (no label) | text field | 100 | (no enabled commit button to watch) |  |
| Test Data Size (MB): | text field | 32 | (no enabled commit button to watch) | Random Seed: |
| (no label) | text field | 234657 | (no enabled commit button to watch) |  |
| Show detailed info about each block file | checkbox | off |  |  |
| Show detailed info about each editing operation | checkbox | off |  |  |
| (no label) | text field |  | (no enabled commit button to watch) |  |

Buttons: Run, Save, Clear, Close.

### Nyquist Prompt

`Tools > Nyquist Prompt...` · command `Effect_Nyquist_Audacity_Nyquist Prompt_Nyquist Prompt` · window "Nyquist Prompt" 526×374 · [screenshot](../evidence/dialogs/img/76.png)

| Field | Control | Default | Range / options | Units |
|---|---|---|---|---|
| Enter Nyquist Command:  | text field |  |  |  |

Buttons: Presets & settings, Debug, Load, Save, Cancel, Apply.

### Regular Interval Labels

`Tools > Regular Interval Labels...` · command `Effect_Nyquist_Steve Daulton_Regular Interval Labels_C:\Program Files\Audacity\plug-ins\equalabel.ny` · window "Regular Interval Labels" 559×416 · [screenshot](../evidence/dialogs/img/77.png)

| Field | Control | Default | Range / options | Units |
|---|---|---|---|---|
| Create labels based on: | dropdown | Number and Interval | Number and Interval, Number of Labels, Label Interval |  |
| Number of labels: | text field | 10 | 10 … 1 (declared by the plug-in) |  |
| Label interval (seconds): | text field | 10.0 | 10 … 0.001 (declared by the plug-in) |  |
| Length of label region (seconds): | text field | 0.0 | 0 … 0 (declared by the plug-in) |  |
| Adjust label interval to fit length: | dropdown | No | No, Yes |  |
| Label text: | text field | Label |  |  |
| Minimum number of digits in label: | dropdown | 2 (Before Label) | None - Text Only, 1 (Before Label), 2 (Before Label), 3 (Before Label), 1 (After Label), 2 (After Label), 3 (After Label) |  |
| Begin numbering from: | text field | 1 | 1 … 0 (declared by the plug-in) |  |
| Message on completion: | dropdown | Details | Details, Warnings only, None |  |

Buttons: Presets & settings, Cancel, Apply.

### Sample Data Export

`Tools > Sample Data Export...` · command `Effect_Nyquist_Steve Daulton_Sample Data Export_C:\Program Files\Audacity\plug-ins\sample-data-export.ny` · window "Sample Data Export" 598×383 · [screenshot](../evidence/dialogs/img/78.png)

| Field | Control | Default | Range / options | Units |
|---|---|---|---|---|
| Limit output to first: | text field | 100 | "samples") … 100 (declared by the plug-in) | samples |
| Measurement scale: | dropdown | dB | dB, Linear |  |
| Export data to: | text field | %USERPROFILE%\Documents\Audacity\sample-data.txt |  |  |
| Index (text files only): | dropdown | None | None, Sample Count, Time Indexed |  |
| Include header information: | dropdown | None | None, Minimal, Standard, All |  |
| Optional header text: | text field |  |  |  |
| Channel layout for stereo: | dropdown | L-R on Same Line | L-R on Same Line, Alternate Lines, L Channel First |  |
| Show messages: | dropdown | Yes | Yes, Errors Only, None |  |

Buttons: Presets & settings, Select a file, Cancel, Apply.

### Sample Data Import

`Tools > Sample Data Import...` · command `Effect_Nyquist_Steve Daulton_Sample Data Import_C:\Program Files\Audacity\plug-ins\sample-data-import.ny` · window "Sample Data Import" 505×205 · [screenshot](../evidence/dialogs/img/79.png)

| Field | Control | Default | Range / options | Units |
|---|---|---|---|---|
| Select file: | text field | %USERPROFILE%\Documents\Audacity\sample-data.txt |  |  |
| Invalid data handling: | dropdown | Throw Error | Throw Error, Read as Zero |  |

Buttons: Presets & settings, Select a file, Preview, Cancel, Generate.


## Extra

### Adjust Playback Volume

`Extra > Mixer > Adjust Playback Volume...` · command `OutputGain` · window "Playback Level" 266×139 · [screenshot](../evidence/dialogs/img/80.png)

| Field | Control | Default | Range / options | Units |
|---|---|---|---|---|
| (no label) | text field | 100 |  |  |

Buttons: OK, Cancel. 1 custom-drawn area(s).

### Adjust Recording Volume

`Extra > Mixer > Adjust Recording Volume...` · command `InputGain` · window "Recording Level" 266×139 · [screenshot](../evidence/dialogs/img/81.png)

| Field | Control | Default | Range / options | Units |
|---|---|---|---|---|
| (no label) | text field | 82 |  |  |

Buttons: OK, Cancel. 1 custom-drawn area(s).

### Adjust Playback Speed

`Extra > Play-at-Speed > Adjust Playback Speed...` · command `SetPlaySpeed` · window "Playback Speed" 266×139 · [screenshot](../evidence/dialogs/img/82.png)

| Field | Control | Default | Range / options | Units |
|---|---|---|---|---|
| (no label) | text field | 1.000 |  |  |

Buttons: OK, Cancel. 1 custom-drawn area(s).

### Change Recording Device

`Extra > Device > Change Recording Device...` · command `InputDevice` · window "Select Recording Device" 328×139 · [screenshot](../evidence/dialogs/img/83.png)

| Field | Control | Default | Range / options | Units |
|---|---|---|---|---|
| Recording Device | dropdown | Microphone (Realtek(R) Audio) | Microsoft Sound Mapper - Input, Microphone (Realtek(R) Audio) |  |

Buttons: OK, Cancel.

### Change Playback Device

`Extra > Device > Change Playback Device...` · command `OutputDevice` · window "Select Playback Device" 332×139 · [screenshot](../evidence/dialogs/img/84.png)

| Field | Control | Default | Range / options | Units |
|---|---|---|---|---|
| Playback Device | dropdown | Realtek HD Audio 2nd output (Re | Microsoft Sound Mapper - Output, Realtek HD Audio 2nd output (Re, ZOWIE XL LCD (NVIDIA High Defin, DELL SE2417HG (NVIDIA High Defi |  |

Buttons: OK, Cancel.

### Change Audio Host

`Extra > Device > Change Audio Host...` · command `AudioHost` · window "Select Audio Host" 277×139 · [screenshot](../evidence/dialogs/img/85.png)

| Field | Control | Default | Range / options | Units |
|---|---|---|---|---|
| Audio Host | dropdown | MME | MME, Windows DirectSound, Windows WASAPI |  |

Buttons: OK, Cancel.

### Change Recording Channels

`Extra > Device > Change Recording Channels...` · command `InputChannels` · window "Select Recording Channels" 330×139 · [screenshot](../evidence/dialogs/img/86.png)

| Field | Control | Default | Range / options | Units |
|---|---|---|---|---|
| Recording Channels | dropdown | 2 (Stereo) Recording Channels | 1 (Mono) Recording Channel, 2 (Stereo) Recording Channels |  |

Buttons: OK, Cancel.

### Export Selected Audio

`Extra > Export > Export Selected Audio...` · command `ExportSel` · window "Export Audio" 511×434 · [screenshot](../evidence/dialogs/img/87.png)

| Field | Control | Default | Range / options | Units |
|---|---|---|---|---|
| File Name: | text field | gap_sine_2s_silence.wav |  |  |
| Folder: | text field | %USERPROFILE%\Documents\Audacity |  |  |
| Format: | dropdown | WAV (Microsoft) | WAV (Microsoft), Other uncompressed files, MP3 Files, Ogg Vorbis Files, Opus Files, FLAC Files, WavPack Files, M4A (AAC) Files (FFmpeg), AC3 Files (FFmpeg), AMR (narrow band) Files (FFmpeg), WMA (version 2) Files (FFmpeg), Custom FFmpeg Export, MP2 Files, (external program) |  |
| Audio options: Mono | radio button | off |  |  |
| Audio options: Stereo | radio button | on |  |  |
| Audio options: Custom mapping | radio button | off |  |  |
| Audio options: Sample Rate | dropdown | 44100 Hz | 8000 Hz, 11025 Hz, 16000 Hz, 22050 Hz, 32000 Hz, 44100 Hz, 48000 Hz, 88200 Hz, 96000 Hz, 176400 Hz, 192000 Hz, 352800 Hz, 384000 Hz, Other... |  |
| Audio options: Encoding | dropdown | Signed 16-bit PCM | Signed 16-bit PCM, Signed 24-bit PCM, Signed 32-bit PCM, Unsigned 8-bit PCM, 32-bit float, 64-bit float, U-Law, A-Law, IMA ADPCM, Microsoft ADPCM, GSM 6.10, 32kbs G721 ADPCM, 16kbs NMS ADPCM, 24kbs NMS ADPCM, 32kbs NMS ADPCM |  |
| Entire Project | radio button | off |  |  |
| Multiple Files | radio button | off |  |  |
| Current Selection | radio button | on |  |  |
| Trim blank space before first clip | checkbox | off |  |  |

Buttons: Browse..., Configure, Edit Metadata..., Cancel, Export.

### Change Pan on Focused Track

`Extra > Track > Change Pan on Focused Track...` · command `TrackPan` · window "Pan" 266×139 · [screenshot](../evidence/dialogs/second-state/img/3.png)

Captured in another state: first clip selected by double-click (its track focused).

| Field | Control | Default | Range / options | Units |
|---|---|---|---|---|
| (no label) | text field | 0 |  |  |

Buttons: OK, Cancel. 1 custom-drawn area(s).

### Change Gain on Focused Track

`Extra > Track > Change Gain on Focused Track...` · command `TrackGain` · window "Volume" 266×139 · [screenshot](../evidence/dialogs/second-state/img/4.png)

Captured in another state: first clip selected by double-click (its track focused).

| Field | Control | Default | Range / options | Units |
|---|---|---|---|---|
| (no label) | text field | 0.0 |  |  |

Buttons: OK, Cancel. 1 custom-drawn area(s).

### Select Time

`Extra > Scriptables I > Select Time...` · command `SelectTime` · window "Select Time" 266×189 · [screenshot](../evidence/dialogs/img/88.png)

| Field | Control | Default | Range / options | Units |
|---|---|---|---|---|
| (no label) | checkbox | on |  |  |
| Start Time: | text field | 0 |  |  |
| (no label) | checkbox | on |  |  |
| End Time: | text field | 0 |  |  |
| (no label) | checkbox | off |  |  |
| Relative To: | dropdown | Project Start | Project Start, Project, Project End, Selection Start, Selection, Selection End |  |

Buttons: OK, Cancel, Help.

### Select Frequencies

`Extra > Scriptables I > Select Frequencies...` · command `SelectFrequencies` · window "Select Frequencies" 266×156 · [screenshot](../evidence/dialogs/img/89.png)

| Field | Control | Default | Range / options | Units |
|---|---|---|---|---|
| (no label) | checkbox | off |  |  |
| High: | text field | 0 |  |  |
| (no label) | checkbox | off |  |  |
| Low: | text field | 0 |  |  |

Buttons: OK, Cancel, Help.

### Select Tracks

`Extra > Scriptables I > Select Tracks...` · command `SelectTracks` · window "Select Tracks" 266×189 · [screenshot](../evidence/dialogs/img/90.png)

| Field | Control | Default | Range / options | Units |
|---|---|---|---|---|
| (no label) | checkbox | off |  |  |
| First Track: | text field | 0 |  |  |
| (no label) | checkbox | off |  |  |
| Track Count: | text field | 1 |  |  |
| Mode: | dropdown | Set | Set, Add, Remove |  |

Buttons: OK, Cancel, Help.

### Set Track Status

`Extra > Scriptables I > Set Track Status...` · command `SetTrackStatus` · window "Set Track Status" 266×168 · [screenshot](../evidence/dialogs/img/91.png)

| Field | Control | Default | Range / options | Units |
|---|---|---|---|---|
| (no label) | checkbox | off |  |  |
| Name: | text field | Unnamed |  |  |
| (no label) | checkbox | off |  |  |
| Selected | checkbox | off |  |  |
| (no label) | checkbox | off |  |  |
| Focused | checkbox | off |  |  |

Buttons: OK, Cancel, Help.

### Set Track Audio

`Extra > Scriptables I > Set Track Audio...` · command `SetTrackAudio` · window "Set Track Audio" 266×245 · [screenshot](../evidence/dialogs/img/92.png)

| Field | Control | Default | Range / options | Units |
|---|---|---|---|---|
| (no label) | checkbox | off |  |  |
| Mute | checkbox | off |  |  |
| (no label) | checkbox | off |  |  |
| Solo | checkbox | off |  |  |
| (no label) | checkbox | off |  |  |
| (no label) | slider | 0 | steps -36 … 36 |  |
| (no label) | checkbox | off |  |  |
| (no label) | slider | 0 | steps -100 … 100 |  |

Buttons: OK, Cancel, Help.

### Set Track Visuals

`Extra > Scriptables I > Set Track Visuals...` · command `SetTrackVisuals` · window "Set Track Visuals" 286×399 · [screenshot](../evidence/dialogs/img/93.png)

| Field | Control | Default | Range / options | Units |
|---|---|---|---|---|
| (no label) | checkbox | off |  |  |
| Height: | text field | 120 |  |  |
| (no label) | checkbox | off |  |  |
| Color: | dropdown | Color 0 | Color 0, Color 1, Color 2, Color 3 |  |
| (no label) | checkbox | off |  |  |
| Display: | dropdown | Waveform | Waveform, Spectrogram, Multi-view |  |
| (no label) | checkbox | off |  |  |
| Scale: | dropdown | Linear (amp) | Linear (amp), Logarithmic (dB), Linear (dB) |  |
| (no label) | checkbox | off |  |  |
| VZoom: | dropdown | Reset | Reset, Times 2, HalfWave |  |
| (no label) | checkbox | off |  |  |
| VZoom Top: | text field | 1 |  |  |
| (no label) | checkbox | off |  |  |
| VZoom Bottom: | text field | -1 |  |  |
| (no label) | checkbox | off |  |  |
| Use Spectral Prefs | checkbox | off |  |  |
| (no label) | checkbox | off |  |  |
| Spectral Select | checkbox | on |  |  |
| (no label) | checkbox | off |  |  |
| Scheme: | dropdown | Color (Roseus) | Color (Roseus), Color (classic), Grayscale, Inverse grayscale |  |

Buttons: OK, Cancel, Help.

### Get Preference

`Extra > Scriptables I > Get Preference...` · command `GetPreference` · window "Get Preference" 266×139 · [screenshot](../evidence/dialogs/img/94.png)

| Field | Control | Default | Range / options | Units |
|---|---|---|---|---|
| Name: | text field |  |  |  |

Buttons: OK, Cancel, Help.

### Set Preference

`Extra > Scriptables I > Set Preference...` · command `SetPreference` · window "Set Preference" 266×181 · [screenshot](../evidence/dialogs/img/95.png)

| Field | Control | Default | Range / options | Units |
|---|---|---|---|---|
| Name: | text field |  |  |  |
| Value: | text field |  |  |  |
| Reload | checkbox | off |  |  |

Buttons: OK, Cancel, Help.

### Set Clip

`Extra > Scriptables I > Set Clip...` · command `SetClip` · window "Set Clip" 266×222 · [screenshot](../evidence/dialogs/img/96.png)

| Field | Control | Default | Range / options | Units |
|---|---|---|---|---|
| (no label) | checkbox | on |  |  |
| At: | text field | 0 |  |  |
| (no label) | checkbox | off |  |  |
| Color: | dropdown | Color 0 | Color 0, Color 1, Color 2, Color 3 |  |
| (no label) | checkbox | off |  |  |
| Start: | text field | 0 |  |  |
| (no label) | checkbox | off |  |  |
| Name: | text field |  |  |  |

Buttons: OK, Cancel, Help.

### Set Envelope

`Extra > Scriptables I > Set Envelope...` · command `SetEnvelope` · window "Set Envelope" 266×181 · [screenshot](../evidence/dialogs/img/97.png)

| Field | Control | Default | Range / options | Units |
|---|---|---|---|---|
| (no label) | checkbox | on |  |  |
| Time: | text field | 0 |  |  |
| (no label) | checkbox | on |  |  |
| Value: | text field | 1 |  |  |
| (no label) | checkbox | off |  |  |
| Delete | checkbox | off |  |  |

Buttons: OK, Cancel, Help.

### Set Label

`Extra > Scriptables I > Set Label...` · command `SetLabel` · window "Set Label" 266×247 · [screenshot](../evidence/dialogs/img/98.png)

| Field | Control | Default | Range / options | Units |
|---|---|---|---|---|
| Label Index | text field | 0 |  |  |
| (no label) | checkbox | on |  |  |
| Text: | text field | empty |  |  |
| (no label) | checkbox | on |  |  |
| Start: | text field | 0 |  |  |
| (no label) | checkbox | on |  |  |
| End: | text field | 0 |  |  |
| (no label) | checkbox | off |  |  |
| Selected | checkbox | off |  |  |

Buttons: OK, Cancel, Help.

### Set Project

`Extra > Scriptables I > Set Project...` · command `SetProject` · window "Set Project" 266×313 · [screenshot](../evidence/dialogs/img/99.png)

| Field | Control | Default | Range / options | Units |
|---|---|---|---|---|
| (no label) | checkbox | off |  |  |
| Name: | text field | Project |  |  |
| (no label) | checkbox | off |  |  |
| Rate: | text field | 44100 |  |  |
| Resize: | checkbox | on |  |  |
| X: | text field | 10 |  |  |
| Y: | text field | 10 |  |  |
| Width: | text field | 1000 |  |  |
| Height: | text field | 900 |  |  |

Buttons: OK, Cancel, Help.

### Select

`Extra > Scriptables II > Select...` · command `Select` · window "Select" 266×364 · [screenshot](../evidence/dialogs/img/100.png)

| Field | Control | Default | Range / options | Units |
|---|---|---|---|---|
| (no label) | checkbox | on |  |  |
| Start Time: | text field | 0 |  |  |
| (no label) | checkbox | on |  |  |
| End Time: | text field | 0 |  |  |
| (no label) | checkbox | off |  |  |
| Relative To: | dropdown | Project Start | Project Start, Project, Project End, Selection Start, Selection, Selection End |  |
| (no label) | checkbox | off |  |  |
| High: | text field | 0 |  |  |
| (no label) | checkbox | off |  |  |
| Low: | text field | 0 |  |  |
| (no label) | checkbox | off |  |  |
| First Track: | text field | 0 |  |  |
| (no label) | checkbox | off |  |  |
| Track Count: | text field | 1 |  |  |
| Mode: | dropdown | Set | Set, Add, Remove |  |

Buttons: OK, Cancel, Help.

### Set Track

`Extra > Scriptables II > Set Track...` · command `SetTrack` · window "Set Track" 286×642 · [screenshot](../evidence/dialogs/img/101.png)

| Field | Control | Default | Range / options | Units |
|---|---|---|---|---|
| (no label) | checkbox | off |  |  |
| Name: | text field | Unnamed |  |  |
| (no label) | checkbox | off |  |  |
| Selected | checkbox | off |  |  |
| (no label) | checkbox | off |  |  |
| Focused | checkbox | off |  |  |
| (no label) | checkbox | off |  |  |
| Mute | checkbox | off |  |  |
| (no label) | checkbox | off |  |  |
| Solo | checkbox | off |  |  |
| (no label) | checkbox | off |  |  |
| (no label) | slider | 0 | steps -36 … 36 |  |
| (no label) | checkbox | off |  |  |
| (no label) | slider | 0 | steps -100 … 100 |  |
| (no label) | checkbox | off |  |  |
| Height: | text field | 120 |  |  |
| (no label) | checkbox | off |  |  |
| Color: | dropdown | Color 0 | Color 0, Color 1, Color 2, Color 3 |  |
| (no label) | checkbox | off |  |  |
| Display: | dropdown | Waveform | Waveform, Spectrogram, Multi-view |  |
| (no label) | checkbox | off |  |  |
| Scale: | dropdown | Linear (amp) | Linear (amp), Logarithmic (dB), Linear (dB) |  |
| (no label) | checkbox | off |  |  |
| VZoom: | dropdown | Reset | Reset, Times 2, HalfWave |  |
| (no label) | checkbox | off |  |  |
| VZoom Top: | text field | 1 |  |  |
| (no label) | checkbox | off |  |  |
| VZoom Bottom: | text field | -1 |  |  |
| (no label) | checkbox | off |  |  |
| Use Spectral Prefs | checkbox | off |  |  |
| (no label) | checkbox | off |  |  |
| Spectral Select | checkbox | on |  |  |
| (no label) | checkbox | off |  |  |
| Scheme: | dropdown | Color (Roseus) | Color (Roseus), Color (classic), Grayscale, Inverse grayscale |  |

Buttons: OK, Cancel, Help.

### Get Info

`Extra > Scriptables II > Get Info...` · command `GetInfo` · window "Get Info" 266×156 · [screenshot](../evidence/dialogs/img/102.png)

| Field | Control | Default | Range / options | Units |
|---|---|---|---|---|
| Type: | dropdown | Commands | Commands, Menus, Preferences, Tracks, Clips, Envelopes, Labels, Boxes, Selection |  |
| Format: | dropdown | JSON | JSON, LISP, Brief |  |

Buttons: OK, Cancel, Help.

### Message

`Extra > Scriptables II > Message...` · command `Message` · window "Message" 422×139 · [screenshot](../evidence/dialogs/img/103.png)

| Field | Control | Default | Range / options | Units |
|---|---|---|---|---|
| Text: | text field | Some message |  |  |

Buttons: OK, Cancel, Help.

### Help

`Extra > Scriptables II > Help...` · command `Help` · window "Help" 266×156 · [screenshot](../evidence/dialogs/img/104.png)

| Field | Control | Default | Range / options | Units |
|---|---|---|---|---|
| Command: | text field | Help |  |  |
| Format: | dropdown | JSON | JSON, LISP, Brief |  |

Buttons: OK, Cancel, Help.

### Import

`Extra > Scriptables II > Import...` · command `Import2` · window "Import2" 266×139 · [screenshot](../evidence/dialogs/img/105.png)

| Field | Control | Default | Range / options | Units |
|---|---|---|---|---|
| File Name: | text field |  |  |  |

Buttons: OK, Cancel, Help.

### Export

`Extra > Scriptables II > Export...` · command `Export2` · window "Export2" 266×156 · [screenshot](../evidence/dialogs/img/106.png)

| Field | Control | Default | Range / options | Units |
|---|---|---|---|---|
| File Name: | text field | %USERPROFILE%\Documents\exported.wav |  |  |
| Number of Channels: | text field | 1 |  |  |

Buttons: OK, Cancel, Help.

### Open Project

`Extra > Scriptables II > Open Project...` · command `OpenProject2` · window "Open Project2" 266×148 · [screenshot](../evidence/dialogs/img/107.png)

| Field | Control | Default | Range / options | Units |
|---|---|---|---|---|
| File Name: | text field | test.aup3 |  |  |
| Add to History | checkbox | off |  |  |

Buttons: OK, Cancel, Help.

### Move Mouse

`Extra > Scriptables II > Move Mouse...` · command `Drag` · window "Drag" 266×321 · [screenshot](../evidence/dialogs/img/108.png)

| Field | Control | Default | Range / options | Units |
|---|---|---|---|---|
| (no label) | checkbox | off |  |  |
| Id: | text field | 11000 |  |  |
| (no label) | checkbox | on |  |  |
| Window Name: | text field | Timeline |  |  |
| (no label) | checkbox | on |  |  |
| From X: | text field | 200 |  |  |
| (no label) | checkbox | on |  |  |
| From Y: | text field | 10 |  |  |
| (no label) | checkbox | off |  |  |
| To X: | text field | 400 |  |  |
| (no label) | checkbox | off |  |  |
| To Y: | text field | 10 |  |  |
| (no label) | checkbox | off |  |  |
| Relative To: | dropdown | Panel | Panel, Application, Track 0, Track 1 |  |

Buttons: OK, Cancel, Help.

### Compare Audio

`Extra > Scriptables II > Compare Audio...` · command `CompareAudio` · window "Compare Audio" 266×139 · [screenshot](../evidence/dialogs/img/109.png)

| Field | Control | Default | Range / options | Units |
|---|---|---|---|---|
| Threshold: | text field | 0 |  |  |

Buttons: OK, Cancel, Help.


## Help

### Audio Device Info

`Help > Diagnostics > Audio Device Info...` · command `DeviceInfo` · window "Audio Device Info" 350×450 · [screenshot](../evidence/dialogs/second-state/img/5.png)

Captured in another state: any; opens after device enumeration (needed more than 3 s).

| Field | Control | Default | Range / options | Units |
|---|---|---|---|---|
| (no label) | text field | ============================== … (116 lines) |  |  |

Buttons: Save, Cancel.

### MIDI Device Info

`Help > Diagnostics > MIDI Device Info...` · command `MidiDeviceInfo` · window "MIDI Device Info" 350×450 · [screenshot](../evidence/dialogs/img/111.png)

| Field | Control | Default | Range / options | Units |
|---|---|---|---|---|
| (no label) | text field | ============================== … (20 lines) |  |  |

Buttons: Save, Cancel.

### Show Log

`Help > Diagnostics > Show Log...` · command `Log` · window "Audacity Log" 400×250 · [screenshot](../evidence/dialogs/img/112.png)

| Field | Control | Default | Range / options | Units |
|---|---|---|---|---|
| (no label) | text field | 00:16:13: Audacity 3.7.2 … (19 lines) |  |  |

Buttons: Save..., Clear, Close.

### Generate Support Data

`Help > Diagnostics > Generate Support Data...` · command `CrashReport` · window "Audacity Support Data" 348×150 · [screenshot](../evidence/dialogs/img/113.png)

| Field | Control | Default | Range / options | Units |
|---|---|---|---|---|
| This may take several seconds | progress-bar |  |  |  |

## Not captured

These commands did not open a dialog in the captured state (a different state, e.g. with a clip selected, may be needed):

- Edit > Audio Clips > Rename Clip...: opens no window; with a clip selected no inline editor became visible either
- Extra > Track > Open Menu on Focused Track...: disabled in this state
