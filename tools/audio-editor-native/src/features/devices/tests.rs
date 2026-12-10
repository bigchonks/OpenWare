use super::COMMANDS;
use crate::model::session::Session;
use crate::shared::json::Json::{self, Number};
use crate::shared::mix::played;
use crate::shared::signal::{RATE, frequency, session, sines};

fn audio_setup() -> Session {
    Session::new(COMMANDS.to_vec(), None)
}

fn devices(session: &Session, key: &str) -> Json {
    let state = session.state();
    let devices = state.get("devices").cloned().unwrap_or(Json::Null);
    devices.get(key).cloned().unwrap_or(Json::Null)
}

fn run(session: &mut Session, command: &str, args: &[(&str, Json)]) -> Result<Json, String> {
    session.run(command, &Json::object(args.iter().cloned()))
}

#[test]
fn the_test_machine_lists_and_chooses_its_two_devices() {
    let session = audio_setup();
    assert_eq!(
        devices(&session, "playback"),
        ["Test Output"].into_iter().collect()
    );
    assert_eq!(
        devices(&session, "recording"),
        ["Test Input"].into_iter().collect()
    );
    assert_eq!(devices(&session, "playbackDevice"), "Test Output".into());
    assert_eq!(devices(&session, "recordingDevice"), "Test Input".into());
    assert_eq!(devices(&session, "recordingChannels"), Number(2.0));
}

#[test]
fn a_device_plugged_in_is_listed_after_a_rescan_and_can_be_chosen() {
    let mut session = audio_setup();
    let plugged = [
        ("name", "Test Output 2".into()),
        ("kind", "playback".into()),
    ];
    run(&mut session, "devices.plug", &plugged).unwrap();
    let chosen = [("device", "Test Output 2".into())];
    assert!(run(&mut session, "devices.playback-device", &chosen).is_err());
    run(&mut session, "devices.rescan", &[]).unwrap();
    let listed = ["Test Output", "Test Output 2"].into_iter().collect();
    assert_eq!(devices(&session, "playback"), listed);
    run(&mut session, "devices.playback-device", &chosen).unwrap();
    assert_eq!(devices(&session, "playbackDevice"), "Test Output 2".into());
}

#[test]
fn recording_takes_one_or_two_channels() {
    let mut session = audio_setup();
    run(
        &mut session,
        "devices.recording-channels",
        &[("channels", Number(1.0))],
    )
    .unwrap();
    assert_eq!(devices(&session, "recordingChannels"), Number(1.0));
    let three = [("channels", Number(3.0))];
    assert!(run(&mut session, "devices.recording-channels", &three).is_err());
    assert_eq!(devices(&session, "recordingChannels"), Number(1.0));
}

#[test]
fn devices_are_not_rescanned_while_playing() {
    let mut session = session(&COMMANDS, &sines(&[440.0]));
    session.project.play(1.0);
    assert!(run(&mut session, "devices.rescan", &[]).is_err());
    let state = session.state();
    let disabled = state.get("disabled").map_or(&[][..], Json::as_array);
    assert!(disabled.contains(&"devices.rescan".into()));
}

#[test]
fn the_playback_device_is_sent_what_played_from_its_start_to_its_end() {
    let mut session = session(&COMMANDS, &sines(&[440.0]));
    let project = &mut session.project;
    project.selection.end = 0.0;
    project.play(1.0);
    project.transport.advance(1.5);
    assert_eq!(project.transport.sent, (0.0, 1.0));
    let sent = played(project, project.transport.sent, RATE as u32);
    assert_eq!(sent.len(), 2);
    assert_eq!(sent[0].len(), RATE as usize);
    assert!((frequency(&sent[1]) - 440.0).abs() < 2.0);
}

#[test]
fn test_input_plays_the_audio_of_the_file_it_is_given() {
    let path = std::env::temp_dir().join(format!("test-input-{}.wav", std::process::id()));
    let spec = hound::WavSpec {
        channels: 1,
        sample_rate: 8000,
        bits_per_sample: 16,
        sample_format: hound::SampleFormat::Int,
    };
    let mut writer = hound::WavWriter::create(&path, spec).unwrap();
    (0..800).for_each(|_| writer.write_sample(8192i16).unwrap());
    writer.finalize().unwrap();
    let mut session = audio_setup();
    let file = Json::object([
        ("name", "in.wav".into()),
        ("path", path.to_string_lossy().as_ref().into()),
    ]);
    run(
        &mut session,
        "devices.test-input",
        &[("files", [file].into_iter().collect())],
    )
    .unwrap();
    let _ = std::fs::remove_file(&path);
    let (rate, channels) = session.devices.input.clone().unwrap_or_default();
    assert_eq!((rate, channels.len(), channels[0].len()), (8000, 1, 800));
    assert!(run(&mut session, "devices.test-input", &[]).is_err());
}

#[test]
fn volumes_scale_the_meter_levels() {
    let mut s = session(&COMMANDS, &sines(&[440.0]));
    s.devices.input = Some((8000, vec![vec![1.0; 800]]));
    let volumes = [("playback", Number(0.5)), ("recording", Number(0.25))];
    run(&mut s, "meter.volume", &volumes).unwrap();
    run(&mut s, "meter.monitor", &[]).unwrap();
    s.project.play(1.0);
    s.project.advance(0.5);
    let input = s.project.input_peaks(&s.devices);
    let peaks = [s.project.played_peaks()[0], input[0]];
    assert_eq!(peaks.map(|peak| (peak * 1e3).round()), [125.0, 250.0]);
}
