use super::tests::{names, run, tracks};
use crate::model::project::{Clip, Track};
use crate::model::session::Session;
use crate::shared::json::Json;

/// A session at 10 Hz of the stereo track stereo, its left channel at 0.5 and its right silent,
/// with the mono track tone below it.
fn stereo() -> Session {
    let mut session = tracks(&["stereo", "tone"]);
    let channels = vec![vec![0.5; 10], vec![0.0; 10]];
    session.project.tracks[0] = Track::new("stereo", 10, channels);
    session
}

fn first_samples(track: &Track) -> Vec<f32> {
    track.clips[0]
        .channels
        .iter()
        .map(|channel| channel[0])
        .collect()
}

#[test]
fn make_stereo_joins_a_mono_track_with_the_one_below() {
    let mut session = tracks(&["tone", "gap"]);
    session.project.tracks[1].clips[0].channels[0][0] = -0.25;
    assert_eq!(
        run(&mut session, "track.make-stereo", r#"{"track": 0}"#),
        Ok(Json::Null)
    );
    assert_eq!(names(&session), ["tone"]);
    let track = &session.project.tracks[0];
    assert_eq!((track.channels, track.clips.len()), (2, 1));
    assert_eq!(first_samples(track), [0.5, -0.25]);
    let refused = run(&mut session, "track.make-stereo", r#"{"track": 0}"#);
    assert!(refused.is_err(), "a stereo track cannot be joined again");
}

#[test]
fn make_stereo_renders_clips_that_do_not_line_up() {
    let mut session = tracks(&["tone", "gap"]);
    session.project.tracks[1].clips[0].start = 0.5;
    assert!(run(&mut session, "track.make-stereo", r#"{"track": 0}"#).is_ok());
    let clip = &session.project.tracks[0].clips[0];
    assert_eq!((clip.start, clip.frames()), (0.0, 15));
    assert_eq!((clip.channels[1][4], clip.channels[1][5]), (0.0, 0.5));
}

#[test]
fn swapping_reverses_a_stereo_tracks_channels_and_refuses_a_mono_one() {
    let mut session = stereo();
    assert!(run(&mut session, "track.swap-channels", r#"{"track": 0}"#).is_ok());
    assert_eq!(first_samples(&session.project.tracks[0]), [0.0, 0.5]);
    let mono = run(&mut session, "track.swap-channels", r#"{"track": 1}"#);
    assert_eq!(mono, Err("'tone' is not a stereo track.".to_string()));
    let history = &session.project.history;
    assert_eq!(
        history.undoes().map(|step| step.name.as_str()),
        Some("Swap Stereo Channels")
    );
}

#[test]
fn splitting_makes_a_mono_track_of_each_channel_in_place() {
    for (command, pan) in [
        ("track.split-stereo", 100.0),
        ("track.split-stereo-to-mono", 0.0),
    ] {
        let mut session = stereo();
        assert!(run(&mut session, command, r#"{"track": 0}"#).is_ok());
        assert_eq!(names(&session), ["stereo", "stereo", "tone"]);
        let [left, right] = [0, 1].map(|at| &session.project.tracks[at]);
        assert_eq!((left.channels, right.channels), (1, 1));
        assert_eq!((left.mix.pan, right.mix.pan), (-pan, pan), "{command}");
        assert_eq!([first_samples(left), first_samples(right)], [[0.5], [0.0]]);
    }
}

#[test]
fn mixing_down_averages_the_selected_stereo_tracks() {
    let mut session = stereo();
    let none = run(&mut session, "tracks.mix-stereo-to-mono", "null");
    assert!(
        none.is_err(),
        "without a selected stereo track nothing is mixed"
    );
    session.project.tracks[0].selected = true;
    assert!(run(&mut session, "tracks.mix-stereo-to-mono", "null").is_ok());
    let track = &session.project.tracks[0];
    assert_eq!((track.channels, first_samples(track)), (1, vec![0.25]));
}

#[test]
fn a_pcm_format_rounds_each_sample_to_its_steps() {
    let mut session = tracks(&["tone"]);
    session.project.tracks[0].clips[0].channels[0][0] = 0.1;
    assert!(
        run(
            &mut session,
            "track.format",
            r#"{"track": 0, "format": "pcm16"}"#
        )
        .is_ok()
    );
    let track = &session.project.tracks[0];
    assert_eq!(track.format.id, "pcm16");
    assert_eq!(first_samples(track), [3277.0 / 32768.0]);
    let unknown = run(
        &mut session,
        "track.format",
        r#"{"track": 0, "format": "pcm8"}"#,
    );
    assert!(unknown.is_err());
}

#[test]
fn a_new_rate_stretches_the_track_without_resampling() {
    let mut session = tracks(&["tone"]);
    let clip = Clip::new("tail".to_string(), 2.0, vec![vec![0.5; 10]]);
    session.project.tracks[0].clips.push(clip);
    assert!(run(&mut session, "track.rate", r#"{"track": 0, "rate": 5}"#).is_ok());
    let track = &session.project.tracks[0];
    let spans: Vec<_> = track
        .clips
        .iter()
        .map(|clip| (clip.start, clip.end(5.0)))
        .collect();
    assert_eq!((track.rate, spans), (5, vec![(0.0, 2.0), (4.0, 6.0)]));
}

#[test]
fn resampling_keeps_the_selected_tracks_length() {
    let mut session = tracks(&["tone", "gap"]);
    let none = run(&mut session, "tracks.resample", r#"{"rate": 20}"#);
    assert_eq!(
        none,
        Err("Select the tracks to resample first.".to_string())
    );
    session.project.tracks[0].selected = true;
    assert!(run(&mut session, "tracks.resample", r#"{"rate": 20}"#).is_ok());
    let [tone, gap] = [0, 1].map(|at| &session.project.tracks[at]);
    assert_eq!(
        (tone.rate, tone.clips[0].frames(), tone.end()),
        (20, 20, 1.0)
    );
    assert_eq!((gap.rate, gap.clips[0].frames()), (10, 10));
}

#[test]
fn mix_and_render_replaces_the_selected_tracks_with_their_mix() {
    let mut session = tracks(&["tone", "gap", "kept"]);
    session.project.tracks[1].mix.gain = -6.0;
    session.project.tracks[0].selected = true;
    session.project.tracks[1].selected = true;
    assert!(run(&mut session, "tracks.mix-and-render", "null").is_ok());
    assert_eq!(names(&session), ["Mix", "kept"]);
    let mix = &session.project.tracks[0];
    assert_eq!((mix.channels, mix.selected), (1, true));
    let peak = first_samples(mix)[0];
    assert!((peak - 0.7506).abs() < 0.001, "{peak}");
}

#[test]
fn mix_and_render_to_a_new_track_keeps_the_tracks() {
    let mut session = tracks(&["tone", "gap"]);
    session.project.tracks[1].selected = true;
    session.project.tracks[1].mix.pan = 50.0;
    assert!(run(&mut session, "tracks.mix-and-render-new", "null").is_ok());
    assert_eq!(names(&session), ["tone", "gap", "gap"]);
    let selected: Vec<bool> = session
        .project
        .tracks
        .iter()
        .map(|track| track.selected)
        .collect();
    assert_eq!(selected, [false, false, true]);
    assert_eq!(
        session.project.tracks[2].channels, 2,
        "a panned track renders in stereo"
    );
}

#[test]
fn wave_color_chooses_one_of_four_instruments() {
    let mut session = tracks(&["tone"]);
    assert!(
        run(
            &mut session,
            "track.wave-color",
            r#"{"track": 0, "instrument": 3}"#
        )
        .is_ok()
    );
    assert_eq!(super::wave_color(&session.project.tracks[0]), "success");
    let fifth = run(
        &mut session,
        "track.wave-color",
        r#"{"track": 0, "instrument": 5}"#,
    );
    assert!(fifth.is_err());
}
