//! Recording from one of the computer's devices.

use super::{Format, Heard, Problem, Wanted, config, format_of, lost, named, names, text};
use cpal::traits::{DeviceTrait, HostTrait, StreamTrait};
use std::sync::Arc;
use std::sync::atomic::{AtomicBool, Ordering};

/// The names of the devices that record.
pub(super) fn devices() -> Vec<String> {
    let host = cpal::default_host();
    names(host.default_input_device(), host.input_devices())
}

pub(super) struct Stream {
    _stream: cpal::Stream,
    format: Format,
    lost: Arc<AtomicBool>,
}

pub(super) fn record(
    device: &str,
    wanted: Wanted,
    mut hear: impl FnMut(Heard<'_>, Format) + Send + 'static,
) -> Result<Stream, String> {
    let host = cpal::default_host();
    let device = named(device, host.default_input_device(), host.input_devices())?;
    let ranges = device.supported_input_configs().map_err(text)?;
    let config = config(ranges, wanted)?;
    let format = format_of(&config);
    let (lost, failed) = lost();
    let mut first = None;
    let take = move |samples: &[f32], info: &cpal::InputCallbackInfo| {
        let captured = info.timestamp().capture;
        let at = captured.duration_since(*first.get_or_insert(captured));
        hear(Heard { samples, at }, format);
    };
    let stream = device.build_input_stream(config, take, failed, None);
    let stream = stream.map_err(text)?;
    stream.play().map_err(text)?;
    Ok(Stream {
        _stream: stream,
        format,
        lost,
    })
}

impl Stream {
    pub(super) fn format(&self) -> Format {
        self.format
    }

    pub(super) fn started(&self) -> bool {
        true
    }

    pub(super) fn problem(&self) -> Option<Problem> {
        self.lost.load(Ordering::Relaxed).then_some(Problem::Lost)
    }
}
