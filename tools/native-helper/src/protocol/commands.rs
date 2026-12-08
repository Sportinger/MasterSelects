//! Command types for the WebSocket protocol

use serde::{Deserialize, Serialize};

/// Incoming commands from browser
#[derive(Clone, Deserialize)]
#[serde(tag = "cmd", rename_all = "snake_case")]
pub enum Command {
    /// Optional native still-render prototype. Paths and executable are owned by the helper.
    Optix { id: String, action: String, #[serde(default)] job_id: Option<String>, #[serde(default)] samples: Option<u32>,
        #[serde(default)] frame: Option<Vec<u8>>, #[serde(default)] reset: bool },
    Repository { id: String, action: String, root: String,
        #[serde(default)] path: Option<String>, #[serde(default)] lease: Option<String>,
        #[serde(default)] upload: Option<String>, #[serde(default)] data: Option<String>,
        #[serde(default)] offset: Option<u64>, #[serde(default)] length: Option<usize>,
        #[serde(default)] limit: Option<usize>, #[serde(default)] cursor: Option<String>,
        #[serde(default)] replace: bool, #[serde(default)] publish: bool,
        #[serde(default)] expected_previous: Option<serde_json::Value>,
    },
    /// Local network line of a shared project: `open` a room, `send` to a device, `drop` one.
    Lan { id: String, action: String, #[serde(default)] room: Option<String>, #[serde(default)] peer: Option<u64>, #[serde(default)] data: Option<String> },
    /// Authenticate with token
    Auth { id: String, token: String },

    /// Get system info
    Info { id: String },

    /// Ping for connection keepalive
    Ping { id: String },

    /// Start publishing browser-encoded H.264/AAC media to an RTMP destination.
    #[serde(rename = "rtmp_start", alias = "rtmpStart")]
    RtmpStart {
        id: String,
        url: String,
        #[serde(rename = "streamKey", alias = "stream_key")]
        stream_key: String,
        video: RtmpVideoConfig,
        audio: RtmpAudioConfig,
    },

    /// Stop the RTMP publisher owned by this WebSocket connection.
    #[serde(rename = "rtmp_stop", alias = "rtmpStop")]
    RtmpStop { id: String },

    /// Download a YouTube video using yt-dlp (legacy command name)
    DownloadYoutube {
        id: String,
        url: String,
        #[serde(default)]
        format_id: Option<String>,
        #[serde(default)]
        output_dir: Option<String>,
    },

    /// Generic download using yt-dlp (supports all platforms: YouTube, TikTok, Instagram, etc.)
    Download {
        id: String,
        url: String,
        #[serde(default)]
        format_id: Option<String>,
        #[serde(default)]
        output_dir: Option<String>,
    },

    /// List available formats for a video URL
    ListFormats { id: String, url: String },

    /// Search YouTube locally through yt-dlp without a platform API key
    SearchVideos {
        id: String,
        query: String,
        #[serde(default)]
        max_results: Option<u8>,
    },

    /// Get a file from local filesystem (for serving downloads)
    GetFile { id: String, path: String },

    /// Locate a file by name in common directories
    Locate {
        id: String,
        filename: String,
        /// Optional additional directories to search
        #[serde(default)]
        search_dirs: Vec<String>,
    },

    // ── File System Commands (for project persistence in Firefox) ──
    /// Write data to a file (text or base64-encoded binary)
    WriteFile {
        id: String,
        path: String,
        data: String,
        /// "utf8" (default) or "base64"
        #[serde(default)]
        encoding: Option<String>,
    },

    /// Create a directory
    CreateDir {
        id: String,
        path: String,
        /// Create parent directories if needed (default: true)
        #[serde(default)]
        recursive: Option<bool>,
    },

    /// List directory contents
    ListDir { id: String, path: String },

    /// Delete a file or directory
    Delete {
        id: String,
        path: String,
        /// Delete directories recursively (default: false)
        #[serde(default)]
        recursive: Option<bool>,
    },

    /// Check if a path exists
    Exists { id: String, path: String },

    /// Rename or move a file/directory
    Rename {
        id: String,
        old_path: String,
        new_path: String,
    },

    /// Grant access to a path the browser already persisted from a user-picked project
    GrantPath { id: String, path: String },

    /// Open a native OS folder picker dialog
    PickFolder {
        id: String,
        /// Optional dialog title
        #[serde(default)]
        title: Option<String>,
        /// Optional starting directory
        #[serde(default)]
        default_path: Option<String>,
    },

    // ── MatAnyone2 AI Video Matting Commands ──
    /// Check MatAnyone2 environment and setup status
    MatAnyoneStatus { id: String },

    /// Set up MatAnyone2 environment (download uv, install Python, create venv, install deps)
    MatAnyoneSetup {
        id: String,
        #[serde(default)]
        python_path: Option<String>,
    },

    /// Download MatAnyone2 model weights from HuggingFace
    MatAnyoneDownloadModel { id: String },

    /// Start the MatAnyone2 inference server
    MatAnyoneStart { id: String },

    /// Stop the MatAnyone2 inference server
    MatAnyoneStop { id: String },

    /// Submit a video matting job
    MatAnyoneMatte {
        id: String,
        video_path: String,
        mask_path: String,
        output_dir: String,
        #[serde(default)]
        start_frame: Option<u32>,
        #[serde(default)]
        end_frame: Option<u32>,
    },

    /// Cancel a running matting job
    MatAnyoneCancel { id: String, job_id: String },

    /// Uninstall MatAnyone2 (remove venv, models, uv)
    MatAnyoneUninstall { id: String },

    // ── MuScriptor local music transcription commands ──
    /// Check the isolated MuScriptor environment, model cache, and sidecar.
    MuscriptorStatus { id: String },

    /// Install the pinned MuScriptor source into its provider-specific venv.
    MuscriptorSetup { id: String },

    /// Download one gated HuggingFace model variant into the local cache.
    MuscriptorDownloadModel {
        id: String,
        #[serde(default = "default_muscriptor_variant")]
        variant: String,
        /// Transient credential. It is passed only to the download subprocess.
        #[serde(default)]
        hf_token: Option<String>,
    },

    /// Start the persistent Python sidecar and load a cached model.
    MuscriptorStart {
        id: String,
        #[serde(default = "default_muscriptor_variant")]
        variant: String,
        #[serde(default)]
        device: Option<String>,
    },

    /// Stop the persistent MuScriptor sidecar.
    MuscriptorStop { id: String },

    /// Transcribe an audio file and stream progress before the terminal result.
    MuscriptorTranscribe {
        id: String,
        audio_path: String,
        #[serde(default)]
        instruments: Option<Vec<String>>,
    },

    /// Cancel one running transcription job.
    MuscriptorCancel { id: String, job_id: String },

    /// Stop MuScriptor and remove only its provider-specific data directory.
    MuscriptorUninstall { id: String },
}

#[derive(Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct RtmpVideoConfig {
    pub width: u32,
    pub height: u32,
    pub fps: f64,
    #[serde(alias = "bitrate_kbps")]
    pub bitrate_kbps: u32,
}

#[derive(Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct RtmpAudioConfig {
    #[serde(alias = "sample_rate")]
    pub sample_rate: u32,
    pub channels: u8,
    #[serde(alias = "bitrate_kbps")]
    pub bitrate_kbps: u32,
}

fn default_muscriptor_variant() -> String {
    "small".to_string()
}

/// Response types
#[derive(Debug, Clone, Serialize)]
#[serde(untagged)]
pub enum Response {
    Ok(OkResponse),
    Error(ErrorResponse),
}

#[derive(Debug, Clone, Serialize)]
pub struct OkResponse {
    pub id: String,
    pub ok: bool,
    #[serde(flatten)]
    pub data: serde_json::Value,
}

#[derive(Debug, Clone, Serialize)]
pub struct ErrorResponse {
    pub id: String,
    pub ok: bool,
    pub error: ErrorInfo,
}

#[derive(Debug, Clone, Serialize)]
pub struct ErrorInfo {
    pub code: String,
    pub message: String,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct RtmpStatusEvent {
    #[serde(rename = "type")]
    pub event_type: &'static str,
    pub state: &'static str,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub message: Option<String>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct RtmpStatsEvent {
    #[serde(rename = "type")]
    pub event_type: &'static str,
    pub sent_bytes: u64,
    pub queued_bytes: u64,
    pub queued_messages: usize,
    pub uptime_ms: u64,
    pub dropped_frames: u64,
}

/// System info response
#[derive(Debug, Clone, Serialize)]
pub struct SystemInfo {
    pub version: String,
    pub ytdlp_available: bool,
    pub download_dir: String,
    pub project_root: String,
    pub fs_commands: bool,
    pub media_search: bool,
    pub matanyone_available: bool,
    pub matanyone_status: String,
}

// Helper functions for creating responses
impl Response {
    pub fn ok(id: impl Into<String>, data: serde_json::Value) -> Self {
        Response::Ok(OkResponse {
            id: id.into(),
            ok: true,
            data,
        })
    }

    pub fn error(
        id: impl Into<String>,
        code: impl Into<String>,
        message: impl Into<String>,
    ) -> Self {
        Response::Error(ErrorResponse {
            id: id.into(),
            ok: false,
            error: ErrorInfo {
                code: code.into(),
                message: message.into(),
            },
        })
    }

    /// Progress response for setup/process steps with step name, percent, and message
    pub fn setup_progress(id: impl Into<String>, step: &str, percent: f32, message: &str) -> Self {
        // Setup implementations use either fractions or percentages. Normalize
        // both forms at the protocol edge and never emit values outside 0..100.
        let normalized = if percent <= 1.0 {
            percent * 100.0
        } else {
            percent
        };
        Response::Ok(OkResponse {
            id: id.into(),
            ok: true,
            data: serde_json::json!({
                "type": "progress",
                "step": step,
                "percent": normalized.clamp(0.0, 100.0),
                "message": message
            }),
        })
    }

    /// Progress response for download percent with speed and eta
    pub fn download_progress(
        id: impl Into<String>,
        percent: u8,
        speed: Option<&str>,
        eta: Option<&str>,
    ) -> Self {
        let mut data = serde_json::json!({ "type": "progress", "percent": percent });
        if let Some(s) = speed {
            data["speed"] = serde_json::json!(s);
        }
        if let Some(e) = eta {
            data["eta"] = serde_json::json!(e);
        }
        Response::Ok(OkResponse {
            id: id.into(),
            ok: true,
            data,
        })
    }

    pub fn rtmp_status(
        id: impl Into<String>,
        state: &'static str,
        message: Option<String>,
    ) -> Self {
        let event = RtmpStatusEvent {
            event_type: "rtmp-status",
            state,
            message,
        };
        Self::ok(id, serde_json::to_value(event).unwrap_or_default())
    }

    pub fn rtmp_stats(id: impl Into<String>, event: RtmpStatsEvent) -> Self {
        Self::ok(id, serde_json::to_value(event).unwrap_or_default())
    }
}

/// Error codes
pub mod error_codes {
    pub const AUTH_REQUIRED: &str = "AUTH_REQUIRED";
    pub const INVALID_TOKEN: &str = "INVALID_TOKEN";
    pub const FILE_NOT_FOUND: &str = "FILE_NOT_FOUND";
    pub const PERMISSION_DENIED: &str = "PERMISSION_DENIED";
    pub const INVALID_PATH: &str = "INVALID_PATH";
    pub const INTERNAL_ERROR: &str = "INTERNAL_ERROR";
    pub const YTDLP_NOT_FOUND: &str = "YTDLP_NOT_FOUND";
    pub const DOWNLOAD_FAILED: &str = "DOWNLOAD_FAILED";
    pub const INVALID_URL: &str = "INVALID_URL";
    pub const WRITE_FAILED: &str = "WRITE_FAILED";
    pub const DIR_NOT_EMPTY: &str = "DIR_NOT_EMPTY";
    pub const ALREADY_EXISTS: &str = "ALREADY_EXISTS";
    pub const MATANYONE_NOT_INSTALLED: &str = "MATANYONE_NOT_INSTALLED";
    pub const MATANYONE_SETUP_FAILED: &str = "MATANYONE_SETUP_FAILED";
    pub const MATANYONE_GPU_REQUIRED: &str = "MATANYONE_GPU_REQUIRED";
    pub const MATANYONE_NOT_RUNNING: &str = "MATANYONE_NOT_RUNNING";
    pub const MATANYONE_INFERENCE_FAILED: &str = "MATANYONE_INFERENCE_FAILED";
    pub const MUSCRIPTOR_NOT_INSTALLED: &str = "MUSCRIPTOR_NOT_INSTALLED";
    pub const MUSCRIPTOR_SETUP_FAILED: &str = "MUSCRIPTOR_SETUP_FAILED";
    pub const MUSCRIPTOR_MODEL_DOWNLOAD_FAILED: &str = "MUSCRIPTOR_MODEL_DOWNLOAD_FAILED";
    pub const MUSCRIPTOR_NOT_RUNNING: &str = "MUSCRIPTOR_NOT_RUNNING";
    pub const MUSCRIPTOR_TRANSCRIPTION_FAILED: &str = "MUSCRIPTOR_TRANSCRIPTION_FAILED";
    pub const RTMP_ALREADY_ACTIVE: &str = "RTMP_ALREADY_ACTIVE";
    pub const RTMP_NOT_ACTIVE: &str = "RTMP_NOT_ACTIVE";
    pub const RTMP_INVALID_TARGET: &str = "RTMP_INVALID_TARGET";
}

impl Command {
    /// Stable log-safe command name. Payloads are deliberately omitted because
    /// auth and model-download commands can carry credentials.
    pub fn name(&self) -> &'static str {
        match self {
            Self::Optix { .. } => "optix",
            Self::Lan { .. } => "lan",
            Self::Auth { .. } => "auth",
            Self::Info { .. } => "info",
            Self::Ping { .. } => "ping",
            Self::Repository { .. } => "repository",
            Self::RtmpStart { .. } => "rtmp_start",
            Self::RtmpStop { .. } => "rtmp_stop",
            Self::DownloadYoutube { .. } => "download_youtube",
            Self::Download { .. } => "download",
            Self::ListFormats { .. } => "list_formats",
            Self::SearchVideos { .. } => "search_videos",
            Self::GetFile { .. } => "get_file",
            Self::Locate { .. } => "locate",
            Self::WriteFile { .. } => "write_file",
            Self::CreateDir { .. } => "create_dir",
            Self::ListDir { .. } => "list_dir",
            Self::Delete { .. } => "delete",
            Self::Exists { .. } => "exists",
            Self::Rename { .. } => "rename",
            Self::GrantPath { .. } => "grant_path",
            Self::PickFolder { .. } => "pick_folder",
            Self::MatAnyoneStatus { .. } => "matanyone_status",
            Self::MatAnyoneSetup { .. } => "matanyone_setup",
            Self::MatAnyoneDownloadModel { .. } => "matanyone_download_model",
            Self::MatAnyoneStart { .. } => "matanyone_start",
            Self::MatAnyoneStop { .. } => "matanyone_stop",
            Self::MatAnyoneMatte { .. } => "matanyone_matte",
            Self::MatAnyoneCancel { .. } => "matanyone_cancel",
            Self::MatAnyoneUninstall { .. } => "matanyone_uninstall",
            Self::MuscriptorStatus { .. } => "muscriptor_status",
            Self::MuscriptorSetup { .. } => "muscriptor_setup",
            Self::MuscriptorDownloadModel { .. } => "muscriptor_download_model",
            Self::MuscriptorStart { .. } => "muscriptor_start",
            Self::MuscriptorStop { .. } => "muscriptor_stop",
            Self::MuscriptorTranscribe { .. } => "muscriptor_transcribe",
            Self::MuscriptorCancel { .. } => "muscriptor_cancel",
            Self::MuscriptorUninstall { .. } => "muscriptor_uninstall",
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn setup_progress_normalizes_fraction_to_percent() {
        let value =
            serde_json::to_value(Response::setup_progress("x", "setup", 0.42, "ok")).unwrap();
        assert_eq!(value["percent"], 42.0);
    }

    #[test]
    fn muscriptor_token_is_deserialized_without_being_required() {
        let cmd: Command =
            serde_json::from_str(r#"{"cmd":"muscriptor_download_model","id":"x"}"#).unwrap();
        match cmd {
            Command::MuscriptorDownloadModel {
                variant, hf_token, ..
            } => {
                assert_eq!(variant, "small");
                assert!(hf_token.is_none());
            }
            _ => panic!("unexpected command"),
        }
    }

    #[test]
    fn rtmp_command_accepts_documented_camel_case_wire_shape() {
        let cmd: Command = serde_json::from_str(
            r#"{"cmd":"rtmpStart","id":"live-1","url":"rtmp://example.com/live","streamKey":"secret","video":{"width":1920,"height":1080,"fps":30,"bitrateKbps":6000},"audio":{"sampleRate":48000,"channels":2,"bitrateKbps":160}}"#,
        )
        .unwrap();
        match cmd {
            Command::RtmpStart {
                id,
                stream_key,
                video,
                audio,
                ..
            } => {
                assert_eq!(id, "live-1");
                assert_eq!(stream_key, "secret");
                assert_eq!(video.bitrate_kbps, 6000);
                assert_eq!(audio.sample_rate, 48_000);
            }
            _ => panic!("unexpected command"),
        }
    }

    #[test]
    fn rtmp_event_uses_standard_response_envelope() {
        let value =
            serde_json::to_value(Response::rtmp_status("live-1", "publishing", None)).unwrap();
        assert_eq!(value["id"], "live-1");
        assert_eq!(value["ok"], true);
        assert_eq!(value["type"], "rtmp-status");
        assert_eq!(value["state"], "publishing");
        assert!(value.get("message").is_none());
    }
}
