/**
 * The audio editor's state, which state() returns in both audio projects: the browser tool's
 * session and the native tool's headless binary. Times are in seconds, frequencies in Hz, levels
 * in dB.
 *
 * Command ids are `<area>.<action>` in lowercase words joined by hyphens. The area is the menu the
 * command sits in (file, edit, select, view, transport, tracks, generate, effect, analyze, tools)
 * or what it acts on (track for one track, clip, label, cursor, focus, history). The action is the
 * menu item or button, shortened: Delete and leave gap is edit.delete-leave-gap. Each menu item or
 * button has its own command. A toggle flips its switch, or sets it to its `on` arg when given.
 *
 * A command acts where its menu item does: on the selection, which is selection.start to
 * selection.end on the tracks whose `selected` is true, and selection.low to selection.high for
 * spectral commands. Tests make the selection with the select commands first. Args carry what the
 * interface asks for or the mouse points at: a dialog's settings, named after their labels in
 * camelCase without the unit and given in that unit (Amplification (dB) is `amplification`),
 * where a setting left out keeps the value the dialog opens with; times; and the item acted on
 * directly, as an index from 0 into the state's arrays: `track` for a track's own controls and its
 * Track menu, with `clip` or `label` for one of its clips or labels. A track command without
 * `track` acts on the focused track.
 *
 * open() is File > Open: it opens a project file, or audio files as a new project with a track for
 * each in the order given, replacing the project without asking. A command whose control opens a
 * file chooser takes the chosen files as `files`. save() writes every file the tool makes, picked
 * by its options (AudioSaveOptions).
 *
 * A problem, such as a file that cannot be read, rejects the call with the text the interface
 * shows and changes nothing, and `problem` holds that text until the next call. A command that
 * does not apply now, listed in `disabled`, changes nothing and resolves; the interface still runs
 * it when its shortcut is pressed. A command whose interface first asks a question, such as Save
 * changes?, takes the answer as an arg, and without one it changes nothing and rejects with the
 * question. A result, such as an analyzer's measurements, is what run resolves with.
 *
 * The interface plays in real time; the headless session's clock moves only with transport.wait.
 */

// Project and tracks

export interface AudioState {
	readonly project: AudioProject;
	/** The tracks in project order, top to bottom. */
	readonly tracks: readonly AudioTrack[];
	readonly selection: AudioSelection;
	/** The index of the track with the keyboard focus, or null when none has it. */
	readonly focus: number | null;
	readonly transport: AudioTransport;
	readonly view: AudioView;
	/** The tool chosen in the Tools toolbar: Selection Tool, Envelope Tool, Draw Tool or Multi-Tool. */
	readonly tool: "select" | "envelope" | "draw" | "multi";
	readonly history: AudioHistory;
	/** What was last cut or copied, or null when nothing was. */
	readonly clipboard: AudioClipboard | null;
	readonly preferences: AudioPreferences;
	/** The ids of the commands whose controls are disabled now, such as history.undo with nothing to undo. */
	readonly disabled: readonly string[];
	/** The problem an alert or message dialog shows now, such as a file that cannot be read, or null. */
	readonly problem: string | null;
}

export interface AudioProject {
	/** The name of the project file it was saved as or opened from, without the extension; empty before then. */
	readonly name: string;
	/** The project rate in Hz, which playback, recording and export use. */
	readonly rate: number;
	/** True while there are changes since the project was last saved, which Save changes? asks about. */
	readonly modified: boolean;
}

export type AudioTrack = AudioWaveTrack | AudioLabelTrack | AudioTimeTrack | AudioNoteTrack;

export interface AudioTrackBase {
	/** The track's name, on its group and name button. Names can repeat. */
	readonly name: string;
	/** True while the track is selected: its name button reads as pressed. */
	readonly selected: boolean;
	/** True while the track is collapsed to a thin row and shows Expand. */
	readonly collapsed: boolean;
	/** The track's height in the track area, in pixels. */
	readonly height: number;
}

/** An audio track. */
export interface AudioWaveTrack extends AudioTrackBase {
	readonly kind: "wave";
	/** 1 for mono, 2 for stereo. */
	readonly channels: number;
	/** The track's sample rate in Hz. */
	readonly rate: number;
	/** How the track stores its samples. */
	readonly format: "pcm16" | "pcm24" | "float32";
	/** The Gain slider, from -36 to 36 dB, 0 by default. */
	readonly gain: number;
	/** The Pan slider in percent, from -100 (left) to 100 (right), 0 for the centre. */
	readonly pan: number;
	readonly mute: boolean;
	readonly solo: boolean;
	/** The values at the bottom and top of the vertical scale, -1 and 1 by default. */
	readonly scale: { readonly bottom: number; readonly top: number };
	/** The clips in time order. Clips on one track never overlap. */
	readonly clips: readonly AudioClip[];
}

export interface AudioClip {
	readonly name: string;
	/** Where the clip starts on the timeline. */
	readonly start: number;
	/** Where the clip ends on the timeline. */
	readonly end: number;
	/** The clip's pitch change in semitones, with cents as hundredths, such as 3 or -0.5; 0 when unchanged. */
	readonly pitch: number;
	/** The clip's speed in percent, 100 when unchanged; at 200 it plays in half the time. */
	readonly speed: number;
}

export interface AudioLabelTrack extends AudioTrackBase {
	readonly kind: "label";
	/** The labels in time order. */
	readonly labels: readonly AudioLabel[];
}

export interface AudioLabel {
	readonly text: string;
	readonly start: number;
	/** Equal to start for a point label. */
	readonly end: number;
}

/** The track whose speed envelope sets how fast the project plays and exports. */
export interface AudioTimeTrack extends AudioTrackBase {
	readonly kind: "time";
	/** The envelope's points in time order; with none, the speed is 100 % throughout. */
	readonly points: readonly { readonly time: number; readonly speed: number }[];
}

export interface AudioNoteTrack extends AudioTrackBase {
	readonly kind: "note";
	/** The notes in time order. */
	readonly notes: readonly AudioNote[];
}

export interface AudioNote {
	/** The MIDI note number: 60 is middle C, C4. */
	readonly pitch: number;
	readonly start: number;
	readonly end: number;
}

// Selection, playback and view

/** The selected time and frequencies. Which tracks are selected is each track's `selected`. */
export interface AudioSelection {
	/** The selection's start. When start and end are equal, the selection is the cursor. */
	readonly start: number;
	readonly end: number;
	/** The lowest selected frequency, or null when no frequencies are selected. */
	readonly low: number | null;
	/** The highest selected frequency, or null when no frequencies are selected. */
	readonly high: number | null;
}

export interface AudioTimeRange {
	readonly start: number;
	readonly end: number;
}

export interface AudioTransport {
	/** What the status bar reads: Stopped., Playing., Paused. or Recording. */
	readonly state: "stopped" | "playing" | "paused" | "recording";
	/** What Audio position reads: the play head's time, or the cursor's while stopped. */
	readonly position: number;
	/**
	 * What playback sent to the playback device during the last transport.wait: the peak of each
	 * device channel in dBFS, left first, and empty when it sent nothing or only silence. The
	 * headless session opens no device; it reports what the interface sends to one.
	 */
	readonly output: readonly number[];
	/** True while looping is on: Enable Looping reads as pressed and playback repeats the loop region. */
	readonly looping: boolean;
	/** The loop region, or null when there is none. */
	readonly loop: AudioTimeRange | null;
}

export interface AudioView {
	/** The time at the left edge of the track area, which the Timeline reads. */
	readonly start: number;
	/** The time at the right edge of the track area. */
	readonly end: number;
	/** The track area's width in pixels, so one pixel's time is (end - start) / width. */
	readonly width: number;
	/** What the Selection toolbar's Selection mode shows. */
	readonly selectionMode: "start-end" | "start-length" | "length-end" | "length-center";
}

// History, clipboard and preferences

export interface AudioHistory {
	/** Every step, oldest first, as the History dialog lists them. Selection, view and playback are not steps. */
	readonly steps: readonly AudioHistoryStep[];
	/** The index in steps of where the project is now. Undo goes back one step and Redo forward one. */
	readonly current: number;
}

export interface AudioHistoryStep {
	/** The name the Undo and Redo items use, such as Delete in Undo Delete. */
	readonly name: string;
	/** What the History dialog shows, such as Deleted 0.50 seconds at t=0.25. */
	readonly description: string;
}

export interface AudioClipboard {
	/** How long the cut or copied time is. */
	readonly length: number;
	/** The kind of each track it came from, in order. */
	readonly tracks: readonly AudioTrack["kind"][];
}

/** The settings in Preferences, each named after its label in camelCase, without the unit. */
export interface AudioPreferences {
	/** Tracks page: what new audio tracks are named before their number, Audio by default. */
	readonly defaultAudioTrackName: string;
	/** Playback page: how far comma and period move the cursor, 1 s by default. */
	readonly shortSeekPeriod: number;
	/** Playback page: how far Shift with comma and period move it, 15 s by default. */
	readonly longSeekPeriod: number;
}

// What save() takes and what commands resolve with

/** The options of save(). Each is optional. */
export interface AudioSaveOptions {
	/**
	 * What to write: wav (the default), aiff, flac, mp3, ogg or opus exports the audio as Export
	 * Audio does; project saves the project as Save Project does; labels exports the labels as
	 * Export Labels does.
	 */
	readonly format?: string;
	/** The file's name. For labels its extension picks the kind: .txt, .srt or .vtt. */
	readonly name?: string;
	/** project, the default, or selection: the selected time of the selected tracks. */
	readonly range?: "project" | "selection";
	/** The sample rate in Hz; the project rate by default. */
	readonly rate?: number;
	/** 1 or 2; by default 1 when every audible track is mono and centred, and 2 otherwise. */
	readonly channels?: number;
	/** How samples are stored, as decodeAudio names it: pcm16 (the default), pcm24, pcm32, pcm8u, float32, float64, ulaw or alaw. */
	readonly encoding?: string;
	/** True leaves out the empty time before the first clip. */
	readonly trimBlank?: boolean;
	/** MP3's Bit Rate Mode: preset, variable, average or constant. */
	readonly bitrateMode?: string;
	/** The bit rate in kbps, for MP3 and Opus. */
	readonly bitrate?: number;
	/** Ogg Vorbis quality, from 0 to 10. */
	readonly quality?: number;
	/** FLAC level, from 0 to 8. */
	readonly level?: number;
	/** FLAC bit depth, 16 or 24. */
	readonly bitDepth?: number;
}

/** What an analyzer's run resolves with. Each analyzer adds its measurements in the section below. */
export interface AudioAnalysis {
	/** The text the analyzer's result dialog shows, when it shows one. */
	readonly message?: string;
}

/**
 * What track.waveform resolves with: for each channel, left first, one entry per pixel column
 * across the visible time, holding the lowest and highest sample drawn there, or null where no
 * clip is.
 */
export interface AudioWaveform {
	readonly channels: readonly (readonly ([number, number] | null)[])[];
}

// Feature fields
//
// Later features add their fields and results below, without changing the core above. To add
// fields to a core type, declare it again with only the new fields, under a comment naming the
// feature, and TypeScript merges the two declarations:
//
//   // audio.spectrogram
//   export interface AudioWaveTrack {
//   	/** How the track is drawn. */
//   	readonly view: "waveform" | "spectrogram" | "multi";
//   }

// audio.effects
export interface AudioState {
	/** The name of the last effect applied, such as Amplify, which Repeat Last Effect reads as Repeat Amplify; null before any. */
	readonly lastEffect: string | null;
}

/** One value an effect's dialog shows: a number, text or a switch, or for Graphic EQ's bands and
 * Filter Curve's points, gains keyed by frequency and a list of points. */
export type AudioEffectValue =
	| number
	| string
	| boolean
	| Readonly<Record<string, number>>
	| readonly Readonly<{ frequency: number; gain: number }>[];

/** What effect.settings resolves with: the values an effect's dialog shows, keyed by arg name, in the args' units. */
export type AudioEffectSettings = Readonly<Record<string, AudioEffectValue>>;

// audio.contrast
/** What analyze.contrast-foreground and analyze.contrast-background resolve with: what Contrast Analysis shows after measuring. */
export interface AudioContrastResult extends AudioAnalysis {
	/** The foreground's average RMS in dB, or null until it is measured. */
	readonly foreground: number | null;
	/** The background's average RMS in dB, or null until it is measured. */
	readonly background: number | null;
	/** The foreground's level less the background's, in dB, or null until both are measured. */
	readonly difference: number | null;
	/** True when the difference is at least 20 dB, as WCAG 2 asks; null until both are measured. */
	readonly passes: boolean | null;
}

// audio.plot-spectrum
export interface AudioSaveOptions {
	/**
	 * For format spectrum, which saves the spectrum of the selected audio as Frequency Analysis's
	 * Export does, one frequency in Hz and level in dB per line: the Algorithm, spectrum (the
	 * default), standard-autocorrelation, cuberoot-autocorrelation, enhanced-autocorrelation or cepstrum.
	 */
	readonly algorithm?: string;
	/** For format spectrum: the Size, from 128 to 131072 in powers of 2, 1024 by default. */
	readonly size?: number;
	/** For format spectrum: the window Function as its option reads, in lowercase with hyphens, such as hann-window (the default). */
	readonly function?: string;
}

// audio.measure-rms
/** What analyze.measure-rms resolves with, such as { rms: [-9.03], message: "Mono -9.03 dB" }. */
export interface AudioMeasureRmsResult extends AudioAnalysis {
	/** The levels the message reads, in dB and in order: Mono, or Left, Right and Stereo for a stereo track. */
	readonly rms: readonly number[];
}

// audio.devices (native)
//
// Fields marked native are the native tool's own: its state has them, the browser tool's does not.
export interface AudioState {
	/** Native: Audio Setup's devices. */
	readonly devices?: AudioDevices;
}

/**
 * The headless session has the test machine's two devices, both listed and chosen at the start:
 * Test Output, and Test Input, which plays what devices.test-input gives it. save with format
 * output writes what the playback device was sent during the last playback or recording, from
 * its start to its end: a stereo WAV at the project rate, silent where it was sent nothing.
 */
export interface AudioDevices {
	/** What Audio Setup > Playback Device lists: the playback devices found at the last scan. */
	readonly playback: readonly string[];
	/** What Audio Setup > Recording Device lists: the recording devices found at the last scan. */
	readonly recording: readonly string[];
	/** The chosen playback device, or null when none is. */
	readonly playbackDevice: string | null;
	/** The chosen recording device, or null when none is. */
	readonly recordingDevice: string | null;
	/** Audio Setup > Recording Channels: 1 (Mono) or 2 (Stereo), the default. */
	readonly recordingChannels: number;
}

// audio.record-options (native)
export interface AudioPreferences {
	/** Native, Recording page: Custom Track Name, off by default; while on, recorded tracks are named from the parts below joined with underscores, such as Take_1. */
	readonly customTrackName?: boolean;
	/** Native, Recording page: the custom name's With textbox, Recorded_Audio by default. */
	readonly with?: string;
	/** Native, Recording page: Track Number, which adds the track's number to the custom name. */
	readonly trackNumber?: boolean;
	/** Native, Recording page: System Date, which adds the date to the custom name. */
	readonly systemDate?: boolean;
	/** Native, Recording page: System Time, which adds the time to the custom name. */
	readonly systemTime?: boolean;
	/** Native, Recording page: Record on a new track, off by default; while on, Record records as Record New Track does. */
	readonly recordOnANewTrack?: boolean;
	/** Native, Recording page: Hear other tracks while recording, on by default; the same switch as Transport Options > Hear other tracks during recording. */
	readonly hearOtherTracksWhileRecording?: boolean;
}

// audio.punch-and-roll (native)
export interface AudioPreferences {
	/** Native, Recording page: Pre-roll, how long Punch and Roll Record plays before the cursor, 5 s by default. */
	readonly preRoll?: number;
	/** Native, Recording page: the Crossfade at Punch and Roll Record's join, in milliseconds, 10 by default. */
	readonly crossfade?: number;
}

// audio.timer-record (native)
//
// save with format timer and a name writes the file of that name that the last timer recording's
// Automatic Save or Automatic Export made. The headless session keeps that file, as it has no
// path to write it to; the interface writes it where Select chose.
export interface AudioState {
	/** Native: what Timer Recording Progress shows, waiting while it counts down to the start and recording until the end; null while no timer recording is set. */
	readonly timer?: "waiting" | "recording" | null;
}

// audio.plugins (native)
export interface AudioState {
	/** Native: the LV2 plug-ins found in the plug-in folders at the last scan, as the Plugin Manager lists them. */
	readonly plugins?: readonly AudioPlugin[];
}

export interface AudioPlugin {
	/** The plug-in's name, as its checkbox and menu item show it, such as Simple Amplifier. */
	readonly name: string;
	/** True while it is checked in the Plugin Manager. */
	readonly enabled: boolean;
	/** Where the menus list it: the menu bar button, then each submenu down to the one holding it; null while it is disabled. */
	readonly menu: readonly string[] | null;
}

// audio.multiple-export
export interface AudioSaveOptions {
	/**
	 * Exports one file per label or per track, in the format `format` names, as the Multiple files
	 * range does with Split files based on Labels or Tracks: each region label gives its span and
	 * each point label runs to the next label. save() gives the files in one ZIP; the native
	 * interface writes them into the chosen folder instead.
	 */
	readonly split?: "labels" | "tracks";
	/** With split, how the files are named: name (Using label/track name, the default), number-before (Numbering before label/track name) or number-after (Numbering after file name prefix). */
	readonly naming?: "name" | "number-before" | "number-after";
	/** With split and naming number-after: the File name prefix. */
	readonly fileNamePrefix?: string;
	/** With split labels: Include audio before first label, false by default. */
	readonly includeAudioBeforeFirstLabel?: boolean;
}

// audio.preferences
//
// app.restart closes the session and opens it again in place, keeping only what the tool keeps
// between sessions. A new session starts as on first use: factory settings, shortcuts, toolbars
// and macros, and nothing to recover.

// audio.edit-behaviours
export interface AudioPreferences {
	/** Tracks Behaviors page: Select all audio if selection required, off by default; while on, a command that needs audio selected acts on all of it when none is. */
	readonly selectAllAudioIfSelectionRequired: boolean;
	/** Tracks Behaviors page: Enable cut lines, off by default; while on, Cut leaves a cut line holding the audio it removed. */
	readonly enableCutLines: boolean;
	/** Tracks Behaviors page: Editing a clip can move other clips, off by default. */
	readonly editingAClipCanMoveOtherClips: boolean;
	/** Tracks Behaviors page: Always paste audio as new clips, off by default. */
	readonly alwaysPasteAudioAsNewClips: boolean;
	/** Tracks Behaviors page: Move track focus cycles, off by default. */
	readonly moveTrackFocusCycles: boolean;
	/** Tracks Behaviors page: Type to create a label, off by default; the same switch as Edit > Labels > Typing Creates New Labels. */
	readonly typeToCreateALabel: boolean;
	/** Tracks Behaviors page: Use dialog for the name of a new label, off by default. */
	readonly useDialogForTheNameOfANewLabel: boolean;
	/** Tracks Behaviors page: the Solo button, multi (Multi-track) or simple (Simple), where soloing a track unsolos the others. */
	readonly soloButton: "multi" | "simple";
}

// audio.shortcuts
export interface AudioState {
	/** The keyboard shortcuts by command id, each written as the spec writes them, such as Ctrl+Shift+Z; a command without one is left out. Pressing a shortcut in the tool runs its command. */
	readonly shortcuts: Readonly<Record<string, readonly string[]>>;
}

// audio.recovery
export interface AudioState {
	/** True while the Recover projects dialog is open: at the start, when the tool ended last time with unsaved work. */
	readonly recoverProjects: boolean;
}

// audio.toolbars
export interface AudioView {
	/** The toolbars shown, by name, such as Transport or Cut/Copy/Paste. */
	readonly toolbars: readonly string[];
}

// audio.extra-menu
export interface AudioPreferences {
	/** Interface page: Show extra menus, off by default; the same switch as View > Extra Menus. */
	readonly showExtraMenus: boolean;
}

// audio.note-tracks
//
// save with format midi saves the note tracks as a Standard MIDI File, as File > Export Other >
// Export MIDI does.

// audio.macros
//
// save with format macro-files gives the files the last macro.files run made, in one ZIP. The
// browser interface saves that ZIP when Files finishes; the native interface writes the files into
// the macro output folder instead.
export interface AudioState {
	/** The macros the Macro Manager lists, by name: Fade Ends and MP3 Conversion, then the person's own. */
	readonly macros: readonly string[];
}

// audio.sample-data
export interface AudioSaveOptions {
	/**
	 * For format sample-data, which saves the sample values of the selected audio as a text file, as
	 * Sample Data Export does: Limit output to first, in samples, 100 by default.
	 */
	readonly limitOutputToFirst?: number;
	/** For format sample-data: Measurement scale, db (the default) or linear. */
	readonly measurementScale?: "db" | "linear";
	/** For format sample-data: Index, none (the default), sample-count or time (Time Indexed). */
	readonly index?: "none" | "sample-count" | "time";
	/** For format sample-data: Include header information, none (the default), minimal, standard or all. */
	readonly includeHeaderInformation?: "none" | "minimal" | "standard" | "all";
	/** For format sample-data: Optional header text. */
	readonly optionalHeaderText?: string;
	/** For format sample-data: Channel layout for stereo, same-line (L-R on Same Line, the default), alternate-lines or left-first (L Channel First). */
	readonly channelLayoutForStereo?: "same-line" | "alternate-lines" | "left-first";
}

// audio.cut-lines
export interface AudioWaveTrack {
	/** Where the track's cut lines are, in time order: each holds the audio Cut removed there while Enable cut lines was checked. */
	readonly cutLines: readonly number[];
}

// audio.send-to
/** A file file.send-to sent to another app. */
export interface AudioSentFile {
	/** The file's name, such as tone.wav. */
	readonly name: string;
	/** The length of its audio in seconds. */
	readonly seconds: number;
	/** Where the native editor wrote it. The browser editor has no path to give. */
	readonly path?: string;
}

/** What file.send-to resolves with: the app that took the files, and the files. */
export interface AudioSent {
	/** The app's id, or null when no app took the files. */
	readonly app: string | null;
	readonly files: readonly AudioSentFile[];
}

// audio.cloud (browser)
/** What file.save-to-cloud resolves with: the file it saved in the cloud storage. */
export interface AudioCloudFile {
	/** The file's id, which file.open-from-cloud takes. */
	readonly id: string;
	/** The file's name, such as tone.audioproj. */
	readonly name: string;
}

// audio.help
/** One row of the Keyboard Shortcuts dialog; help.keyboard-shortcuts resolves with a list of them. */
export interface AudioShortcutRow {
	/** The menu the row is grouped under, such as Edit. */
	readonly menu: string;
	/** The command's name as its menu item reads, such as Trim Audio. */
	readonly name: string;
	/** Its shortcuts, such as Ctrl+T. */
	readonly shortcuts: readonly string[];
}

/** What help.about resolves with: what the About dialog shows. */
export interface AudioAbout {
	/** The tool's name. */
	readonly name: string;
	/** Its version number, such as 1.4.0. */
	readonly version: string;
}

// audio.agents (native)

export interface AudioState {
	/** Whether AI agents may use the open window, which agents.allow and its preference switch. */
	readonly agents?: { readonly allowed: boolean };
	/** The code of the language the editor is shown in, which preferences.language sets. */
	readonly language?: string;
}

// audio.updates (native)
//
// The version and the updates come from the openware-native crate (packages/native-sdk): the tool
// shows what the crate gives and runs the check and the installation through it. The tests name
// update sites of their own with the crate's test settings.
export interface AudioState {
	/** Native: what Help > About and Software Update show about versions. */
	readonly updates: AudioUpdates;
}

export interface AudioUpdates {
	/** The version of this build, as About shows it, such as 1.4.2. */
	readonly installed: string;
	/** The channel Software Update reads, Stable by default; the choice is kept between sessions. */
	readonly channel: "stable" | "preview";
	/**
	 * What Software Update says: unchecked before the first check, current when this build is the
	 * channel's newest, available when a newer version is offered, installed once that version has
	 * replaced this build and waits for the restart.
	 */
	readonly status: "unchecked" | "current" | "available" | "installed";
	/** The version offered or installed; null while status is unchecked or current. */
	readonly version: string | null;
	/** What is new in each version after this build's, newest first; empty unless one is offered or installed. */
	readonly changes: readonly AudioUpdateChange[];
	/** Whether Update and Restart can install the offered version in place; false means Open Download Page is offered instead. */
	readonly installable: boolean;
}

/** One version in Software Update's What's new list. */
export interface AudioUpdateChange {
	readonly version: string;
	/** The features the version added, in Openware's words. */
	readonly added: readonly string[];
	/** The bugs it fixed. */
	readonly fixed: readonly string[];
}

// audio.spectrogram
export interface AudioWaveTrack {
	/** How the track is drawn: Waveform, Spectrogram, or both one above the other while Multi-view is on. */
	readonly view: "waveform" | "spectrogram" | "multi";
	/** The track's Spectrogram Settings. */
	readonly spectrogram: AudioSpectrogramSettings;
}

/** The settings in Spectrogram Settings, named after their labels without the unit. */
export interface AudioSpectrogramSettings {
	/** Scale, mel by default. */
	readonly scale: "linear" | "logarithmic" | "mel" | "bark" | "erb" | "period";
	/** Min Frequency in Hz, 0 by default. */
	readonly minFrequency: number;
	/** Max Frequency in Hz, 20000 by default. */
	readonly maxFrequency: number;
	/** Gain in dB, 20 by default. */
	readonly gain: number;
	/** Range in dB, 80 by default. */
	readonly range: number;
	/** High boost in dB per decade, 0 by default. */
	readonly highBoost: number;
	/** Scheme, color-roseus by default. */
	readonly scheme: "color-roseus" | "color-classic" | "grayscale" | "inverse-grayscale";
	/** Algorithm, frequencies by default. */
	readonly algorithm: "frequencies" | "reassignment" | "pitch-eac";
	/** Window size, from 8 to 32768 in powers of 2, 2048 by default. */
	readonly windowSize: number;
	/** Window type as its option reads, in lowercase with hyphens, hann by default. */
	readonly windowType: string;
	/** Zero padding factor, from 1 to 16, 2 by default. */
	readonly zeroPaddingFactor: number;
}

/**
 * What track.spectrogram resolves with: the frequencies at the ends of the vertical scale, and for
 * each channel, left first, the level in dB of each pixel row of the picture from the bottom up,
 * averaged across the visible time.
 */
export interface AudioSpectrogram {
	readonly scale: { readonly bottom: number; readonly top: number };
	readonly channels: readonly (readonly number[])[];
}

// audio.spectral-selection
export interface AudioView {
	/** What Spectral selection mode shows: Low and High frequencies, or Center frequency, the geometric middle of low and high, and Width in octaves. */
	readonly spectralSelectionMode: "low-high" | "center-width";
}

// audio.waveform-views
export interface AudioWaveTrack {
	/** The vertical scale's kind, from its menu: Linear (amp), Logarithmic (dB) or Linear (dB). In the dB kinds `scale` is in dB, -60 to 0. */
	readonly scaleType: "linear-amp" | "logarithmic-db" | "linear-db";
}

export interface AudioView {
	/** View > Show Clipping in Waveform, off by default. */
	readonly showClipping: boolean;
	/** View > Show RMS in Waveform, off by default. */
	readonly showRms: boolean;
}

export interface AudioWaveform {
	/** For each channel, one entry per pixel column: true where the column is drawn as clipped, which only happens while Show Clipping in Waveform is on. */
	readonly clipped: readonly (readonly boolean[])[];
}

// audio.envelope
export interface AudioClip {
	/** The volume envelope's points in time order, each a time on the timeline and a value, the level as a share of full level; empty for full level throughout. */
	readonly envelope: readonly { readonly time: number; readonly value: number }[];
}

// audio.realtime-effects
export interface AudioWaveTrack {
	/** The track's realtime effects in the order they process, top to bottom in the side panel. */
	readonly realtimeEffects: readonly AudioRealtimeEffect[];
	/** Enable effects, true by default; false while the whole stack is turned off. */
	readonly realtimeEnabled: boolean;
}

export interface AudioRealtimeEffect {
	/** The effect's name as the Effect menu shows it, such as Amplify. */
	readonly name: string;
	/** Its Enabled toggle; false while the effect is bypassed. */
	readonly enabled: boolean;
	/** Its settings, keyed by the arg names of its effect command, such as { amplification: -6 }. */
	readonly settings: AudioEffectSettings;
}

export interface AudioState {
	/** The index of the track whose realtime effects the side panel shows, or null while it is closed. */
	readonly effectsPanel: number | null;
}

// audio.snapping
export interface AudioView {
	/** How dragged selection edges, moved clips and labels snap: off, to the nearest grid line, or to the one before (Snap-To Prior). Snap reads as checked while it is not off. */
	readonly snap: "off" | "nearest" | "prior";
	/** What Snap to shows, in lowercase, such as seconds or 1/8, the default. */
	readonly snapTo: string;
}

// audio.beats
export interface AudioView {
	/** What View > Timeline shows: Minutes and Seconds, the default, or Beats and Measures. */
	readonly timeline: "seconds" | "beats";
}

export interface AudioProject {
	/** The Time Signature toolbar's Tempo in beats per minute, 120 by default. */
	readonly tempo: number;
	/** Time signature upper, beats per bar, and lower, the note value of a beat; 4 and 4 by default. */
	readonly timeSignature: { readonly upper: number; readonly lower: number };
}

// audio.sync-lock
export interface AudioState {
	/** Tracks > Keep tracks synchronized (Sync-Lock), off by default. */
	readonly syncLock: boolean;
}

// audio.align
export interface AudioState {
	/** Tracks > Align Tracks > Move Selection with Tracks, off by default. */
	readonly moveSelectionWithTracks: boolean;
}

// audio.meters
export interface AudioState {
	readonly meters: AudioMeters;
}

export interface AudioMeters {
	/** What the Playback meter reads: each channel's recent peak in dB, left first; empty while it reads nothing. */
	readonly playback: readonly number[];
	/** True while the Playback meter shows its clip indicator. */
	readonly clipped: boolean;
	/** Native: what the Recording meter reads while recording or monitoring, as playback does for the Playback meter. */
	readonly recording?: readonly number[];
	/** Native: true while monitoring the recording device, which a click on the Recording Meter starts. */
	readonly monitoring?: boolean;
}

// audio.play-at-speed
export interface AudioTransport {
	/** The Play-at-Speed toolbar's Playback speed, from 0.01 to 3, 1 by default. */
	readonly speed: number;
}

// audio.scrub
export interface AudioView {
	/** Transport > Scrubbing > Scrub Ruler, off by default; true while the Scrub ruler shows below the Timeline. */
	readonly scrubRuler: boolean;
}

// audio.play-view
export interface AudioView {
	/** Continuous scrolling, off by default; while on, the play head stays in the middle of the track area and the audio scrolls past it. */
	readonly continuousScrolling: boolean;
}
