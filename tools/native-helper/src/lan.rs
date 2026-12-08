//! Lets devices in the local network reach a shared project without internet.
//!
//! A browser page cannot accept connections and an HTTPS page cannot open `ws://` to another computer, so other
//! devices connect by WebRTC to this helper. The invitation carries everything they need (address, certificate
//! fingerprint, ICE password), hence no signalling server. The helper only passes text between a device and the
//! editor tab that runs the room; it does not know the protocol.

use std::collections::{HashMap, HashSet, VecDeque};
use std::net::{IpAddr, Ipv4Addr, SocketAddr};
use std::path::{Path, PathBuf};
use std::sync::Arc;
use std::time::{Duration, Instant};

use anyhow::{anyhow, Context, Result};
use base64::{engine::general_purpose::STANDARD, Engine};
use serde::{Deserialize, Serialize};
use str0m::channel::ChannelId;
use str0m::config::{CryptoProvider, DtlsCert};
use str0m::ice::{IceCreds, StunMessage, TransId};
use str0m::net::{Protocol, Receive};
use str0m::{Candidate, Event, IceConnectionState, Input, Output, Rtc, RtcConfig};
use tokio::net::UdpSocket;
use tokio::sync::{mpsc, oneshot, Mutex};
use tracing::{info, warn};

use crate::protocol::{Command, Response};

/// Devices the editor admitted.
const MAX_PEERS: usize = 64;
/// Devices that still have to prove themselves. They never take the place of an admitted one.
const MAX_WAITING: usize = 32;
const MAX_MESSAGE: usize = 200 * 1024;
const MAX_QUEUED: usize = 8 * 1024 * 1024;
/// Time to connect, name a room and be admitted by the editor with a valid invitation.
const PROVE: Duration = Duration::from_secs(8);
/// Connection names that cannot be used again.
const USED_NAMES: usize = 20_000;
/// A page that reloads opens its room again within this time; after that the port closes.
const KEEP_OPEN: Duration = Duration::from_secs(30);
/// Time for the last packets of a channel that is being closed.
const LINGER: Duration = Duration::from_millis(500);

/// Told to a device before its line ends: closing a channel alone may never reach it.
const AWAY: &str = "away";

/// Browsers choose a new name for every connection and sign it with the password from the invitation. Each name works
/// once, so a recorded first packet opens nothing. Clocks are not compared: devices without internet may be far off.
#[derive(Default)]
struct UsedNames {
    known: HashSet<String>,
    order: VecDeque<String>,
}

impl UsedNames {
    /// False when the name was used before.
    fn take(&mut self, name: &str) -> bool {
        if !self.known.insert(name.to_string()) {
            return false;
        }
        self.order.push_back(name.to_string());
        if self.order.len() > USED_NAMES {
            if let Some(oldest) = self.order.pop_front() {
                self.known.remove(&oldest);
            }
        }
        true
    }
}

/// What the line holds right now.
struct Usage {
    rooms: usize,
    #[cfg(test)]
    admitted: usize,
    #[cfg(test)]
    waiting: usize,
}

pub type Events = mpsc::UnboundedSender<String>;

/// Stays the same across restarts, so invited devices find their way back.
#[derive(Clone, Serialize, Deserialize)]
struct Identity {
    certificate: String,
    key: String,
    ufrag: String,
    password: String,
}

impl Identity {
    fn load(path: &Path, provider: &CryptoProvider) -> Result<Self> {
        if let Some(known) = std::fs::read(path).ok().and_then(|text| serde_json::from_slice(&text).ok()) {
            return Ok(known);
        }
        let cert = provider
            .dtls_provider
            .generate_certificate()
            .ok_or_else(|| anyhow!("No certificate could be created"))?;
        let mut ufrag = crate::session::generate_auth_token();
        ufrag.truncate(8);
        let created = Self {
            certificate: STANDARD.encode(&cert.certificate),
            key: STANDARD.encode(&cert.private_key),
            ufrag,
            password: crate::session::generate_auth_token(),
        };
        if let Err(error) = created.save(path) {
            warn!("The local network identity was not saved, invitations end with this run: {error}");
        }
        Ok(created)
    }

    fn save(&self, path: &Path) -> Result<()> {
        use std::io::Write;
        if let Some(parent) = path.parent() {
            std::fs::create_dir_all(parent)?;
        }
        let mut options = std::fs::OpenOptions::new();
        options.write(true).create(true).truncate(true);
        #[cfg(unix)]
        std::os::unix::fs::OpenOptionsExt::mode(&mut options, 0o600);
        options.open(path)?.write_all(&serde_json::to_vec(self)?)?;
        Ok(())
    }

    fn cert(&self) -> Result<DtlsCert> {
        Ok(DtlsCert {
            certificate: STANDARD.decode(&self.certificate)?,
            private_key: STANDARD.decode(&self.key)?,
        })
    }
}

enum Order {
    Open { room: String, owner: u64, events: Events },
    Send { owner: u64, peer: u64, data: String },
    Admit { owner: u64, peer: u64 },
    Drop { owner: u64, peer: u64 },
    Leave { owner: u64 },
    Usage { answer: oneshot::Sender<Usage> },
}

#[derive(Clone)]
struct Running {
    orders: mpsc::UnboundedSender<Order>,
    access: serde_json::Value,
}

/// The port is open to the network only while a project is shared there.
pub struct LanHub {
    port: u16,
    identity: PathBuf,
    running: Arc<Mutex<Option<Running>>>,
    /// Outlives the open port.
    used: Arc<std::sync::Mutex<UsedNames>>,
}

impl LanHub {
    pub fn new(port: u16) -> Self {
        let folder = dirs::data_local_dir().unwrap_or_else(std::env::temp_dir);
        Self::with_identity(port, folder.join("MasterSelects").join("lan-identity.json"))
    }

    fn with_identity(port: u16, identity: PathBuf) -> Self {
        Self { port, identity, running: Arc::new(Mutex::new(None)), used: Arc::default() }
    }

    /// `owner` is the WebSocket connection of the editor tab that runs the room.
    pub async fn handle(&self, owner: u64, events: &Events, command: Command) -> Response {
        let Command::Lan { id, action, room, peer, data } = command else {
            unreachable!("only local network commands arrive here")
        };
        let order = match (action.as_str(), room, peer, data) {
            ("open", Some(room), _, _) => Order::Open { room, owner, events: events.clone() },
            ("send", _, Some(peer), Some(data)) => Order::Send { owner, peer, data },
            ("admit", _, Some(peer), _) => Order::Admit { owner, peer },
            ("drop", _, Some(peer), _) => Order::Drop { owner, peer },
            _ => return Response::error(id, "LAN_COMMAND", "Unknown local network command"),
        };
        match self.running().await {
            Ok(running) => {
                let _ = running.orders.send(order);
                let mut access = running.access;
                // Read each time: the computer may have changed its network.
                access["addresses"] = serde_json::json!(addresses());
                Response::ok(id, access)
            }
            Err(error) => Response::error(id, "LAN_UNAVAILABLE", format!("{error:#}")),
        }
    }

    pub async fn leave(&self, owner: u64) {
        if let Some(running) = self.running.lock().await.as_ref() {
            let _ = running.orders.send(Order::Leave { owner });
        }
        let running = self.running.clone();
        tokio::spawn(async move {
            tokio::time::sleep(KEEP_OPEN).await;
            // Locked meanwhile, so no room can open on a line that is about to end.
            let mut running = running.lock().await;
            let Some(active) = running.as_ref() else { return };
            let (answer, usage) = oneshot::channel();
            let _ = active.orders.send(Order::Usage { answer });
            if usage.await.map_or(true, |usage| usage.rooms == 0) {
                *running = None;
                info!("Local network line closed");
            }
        });
    }

    async fn running(&self) -> Result<Running> {
        let mut running = self.running.lock().await;
        if let Some(active) = running.as_ref().filter(|active| !active.orders.is_closed()) {
            return Ok(active.clone());
        }
        let socket = UdpSocket::bind((Ipv4Addr::UNSPECIFIED, self.port))
            .await
            .with_context(|| format!("UDP port {} is not available", self.port))?;
        let provider = Arc::new(str0m::crypto::from_feature_flags());
        let identity = Identity::load(&self.identity, &provider)?;
        let mut line = Line {
            local: SocketAddr::from((Ipv4Addr::LOCALHOST, socket.local_addr()?.port())),
            socket,
            provider,
            cert: identity.cert()?,
            creds: IceCreds { ufrag: identity.ufrag.clone(), pass: identity.password.clone() },
            peers: HashMap::new(),
            rooms: HashMap::new(),
            used: self.used.clone(),
            next: 1,
        };
        let access = serde_json::json!({
            "port": line.local.port(),
            "fingerprint": line.rtc()?.direct_api().local_dtls_fingerprint().to_string(),
            "ufrag": identity.ufrag,
            "password": identity.password,
        });
        let (orders, receiver) = mpsc::unbounded_channel();
        tokio::spawn(async move { line.run(receiver).await });
        info!("Local network line open on UDP port {}", self.port);
        Ok(running.insert(Running { orders, access }).clone())
    }
}

/// Addresses other devices may reach, home and office networks first.
fn addresses() -> Vec<String> {
    let mut found: Vec<Ipv4Addr> = if_addrs::get_if_addrs()
        .unwrap_or_default()
        .into_iter()
        .filter_map(|interface| match interface.ip() {
            IpAddr::V4(ip) if !ip.is_loopback() => Some(ip),
            _ => None,
        })
        .collect();
    // 172.16/12 is mostly virtual networks of containers; 169.254 a cable without a router.
    found.sort_by_key(|ip| match ip.octets() {
        [192, 168, ..] => 0,
        [10, ..] => 1,
        [169, 254, ..] => 2,
        _ => 3,
    });
    found.dedup();
    found.truncate(6);
    found.iter().map(ToString::to_string).collect()
}

struct Host {
    owner: u64,
    events: Events,
}

struct Peer {
    rtc: Rtc,
    address: IpAddr,
    since: Instant,
    admitted: bool,
    /// Where each signed request came from first, until the channel is open.
    asked: HashMap<TransId, SocketAddr>,
    sources: HashSet<SocketAddr>,
    room: Option<(String, ChannelId)>,
    queue: VecDeque<String>,
    queued: usize,
    closing: Option<Instant>,
    hung_up: bool,
}

struct Line {
    socket: UdpSocket,
    /// str0m matches packets by the address they were sent to. One name serves all: the system routes the answers.
    local: SocketAddr,
    provider: Arc<CryptoProvider>,
    cert: DtlsCert,
    creds: IceCreds,
    peers: HashMap<u64, Peer>,
    rooms: HashMap<String, Host>,
    used: Arc<std::sync::Mutex<UsedNames>>,
    next: u64,
}

impl Peer {
    /// A recorded request repeated from elsewhere must not move the connection there.
    fn trusts(&mut self, request: TransId, source: SocketAddr) -> bool {
        if self.room.is_some() {
            return self.sources.contains(&source);
        }
        let first = *self.asked.entry(request).or_insert(source) == source;
        if first {
            self.sources.insert(source);
        }
        first
    }

    fn hang_up(&mut self) {
        if self.closing.is_none() {
            self.closing = Some(Instant::now());
            self.queued += AWAY.len();
            self.queue.push_back(AWAY.to_string());
        }
    }
}

impl Line {
    fn rtc(&self) -> Result<Rtc> {
        let mut rtc = RtcConfig::new()
            .set_crypto_provider(self.provider.clone())
            .set_dtls_cert(self.cert.clone())
            .set_local_ice_credentials(self.creds.clone())
            .set_ice_lite(true)
            // The device proves itself to the room; it verifies this helper by the fingerprint in the invitation.
            .set_fingerprint_verification(false)
            .build(Instant::now());
        rtc.add_local_candidate(Candidate::host(self.local, "udp")?);
        Ok(rtc)
    }

    async fn run(&mut self, mut orders: mpsc::UnboundedReceiver<Order>) {
        let mut buffer = vec![0; 2000];
        loop {
            let next = self.drive().await;
            tokio::select! {
                received = self.socket.recv_from(&mut buffer) => match received {
                    Ok((length, source)) => self.packet(&buffer[..length], source),
                    // Windows reports a vanished device this way.
                    Err(error) => warn!("Local network line: {error}"),
                },
                order = orders.recv() => match order {
                    Some(order) => self.order(order),
                    None => return,
                },
                _ = tokio::time::sleep_until(next.into()) => {}
            }
        }
    }

    fn packet(&mut self, bytes: &[u8], source: SocketAddr) {
        let Ok(contents) = bytes.try_into() else { return };
        let now = Instant::now();
        let input = Input::Receive(now, Receive { proto: Protocol::Udp, source, destination: self.local, contents });
        if let Some(peer) = self.peers.values_mut().find(|peer| peer.rtc.accepts(&input)) {
            if let Ok(stun) = StunMessage::parse(bytes) {
                if !peer.trusts(stun.trans_id(), source) {
                    return;
                }
            }
            if peer.rtc.handle_input(input).is_err() {
                peer.rtc.disconnect();
            }
            return;
        }
        // A new device. The name it chose for itself is in its first packet.
        let Ok(stun) = StunMessage::parse(bytes) else { return };
        let Some((local, remote)) = stun.split_username() else { return };
        if local != self.creds.ufrag || !stun.is_binding_request() {
            return;
        }
        let Ok(mut rtc) = self.rtc() else { return };
        let mut api = rtc.direct_api();
        // Its password would only be needed for requests from here, which ICE lite never sends.
        api.set_remote_ice_credentials(IceCreds { ufrag: remote.to_string(), pass: String::new() });
        if let Ok(unknown) = format!("sha-256 {}", ["00"; 32].join(":")).parse() {
            api.set_remote_fingerprint(unknown);
        }
        // `accepts` checks the signature: only then does the name count as used.
        if !rtc.accepts(&input) || !self.used.lock().is_ok_and(|mut used| used.take(remote)) {
            return;
        }
        let mut api = rtc.direct_api();
        if api.start_dtls(false).is_err() {
            return;
        }
        api.start_sctp(false);
        if rtc.handle_input(input).is_err() {
            return;
        }
        let waiting = self.peers.iter().filter(|(_, peer)| !peer.admitted);
        if waiting.clone().count() >= MAX_WAITING {
            if let Some(oldest) = waiting.map(|(&id, _)| id).min() {
                self.remove(oldest);
            }
        }
        let peer = Peer { rtc, address: source.ip(), since: now, admitted: false, asked: HashMap::from([(stun.trans_id(), source)]), sources: HashSet::from([source]), room: None, queue: VecDeque::new(), queued: 0, closing: None, hung_up: false };
        self.peers.insert(self.next, peer);
        self.next += 1;
    }

    fn order(&mut self, order: Order) {
        match order {
            Order::Open { room, owner, events } => {
                if let Some(before) = self.rooms.insert(room.clone(), Host { owner, events }) {
                    if before.owner != owner {
                        let _ = before.events.send(serde_json::json!({"type": "lan", "event": "replaced", "room": room}).to_string());
                    }
                    // They introduce themselves to the new tab.
                    self.hang_up(&room);
                }
            }
            Order::Send { owner, peer, data } => {
                if let Some(peer) = self.owned(owner, peer) {
                    peer.queued += data.len();
                    peer.queue.push_back(data);
                }
            }
            Order::Admit { owner, peer } => {
                let full = self.peers.values().filter(|peer| peer.admitted).count() >= MAX_PEERS;
                if let Some(peer) = self.owned(owner, peer).filter(|peer| !peer.admitted) {
                    if full {
                        warn!("A device was turned away: {MAX_PEERS} devices are connected");
                        peer.hang_up();
                    } else {
                        peer.admitted = true;
                    }
                }
            }
            Order::Drop { owner, peer } => {
                if let Some(peer) = self.owned(owner, peer) {
                    peer.hang_up();
                }
            }
            Order::Usage { answer } => {
                let _ = answer.send(Usage {
                    rooms: self.rooms.len(),
                    #[cfg(test)]
                    admitted: self.peers.values().filter(|peer| peer.admitted).count(),
                    #[cfg(test)]
                    waiting: self.peers.values().filter(|peer| !peer.admitted).count(),
                });
            }
            Order::Leave { owner } => {
                let rooms: Vec<String> = self.rooms.iter().filter(|(_, host)| host.owner == owner).map(|(room, _)| room.clone()).collect();
                for room in rooms {
                    self.rooms.remove(&room);
                    self.hang_up(&room);
                }
            }
        }
    }

    fn remove(&mut self, id: u64) {
        let Some(peer) = self.peers.remove(&id) else { return };
        if let Some(host) = peer.room.as_ref().and_then(|(name, _)| self.rooms.get(name)) {
            let _ = host.events.send(serde_json::json!({"type": "lan", "event": "closed", "peer": id}).to_string());
        }
    }

    fn owned(&mut self, owner: u64, peer: u64) -> Option<&mut Peer> {
        let peer = self.peers.get_mut(&peer)?;
        let (room, _) = peer.room.as_ref()?;
        (self.rooms.get(room)?.owner == owner).then_some(peer)
    }

    fn hang_up(&mut self, room: &str) {
        for peer in self.peers.values_mut() {
            if peer.room.as_ref().is_some_and(|(name, _)| name == room) {
                peer.room = peer.room.take().map(|(_, channel)| (String::new(), channel));
                peer.hang_up();
            }
        }
    }

    /// Sends what is due and returns when to look again.
    async fn drive(&mut self) -> Instant {
        let now = Instant::now();
        let mut next = now + Duration::from_secs(1);
        let mut gone = Vec::new();
        for (&id, peer) in &mut self.peers {
            if peer.rtc.handle_input(Input::Timeout(now)).is_err() {
                peer.rtc.disconnect();
            }
            let tell = |room: &Option<(String, ChannelId)>, event: serde_json::Value| {
                if let Some(host) = room.as_ref().and_then(|(name, _)| self.rooms.get(name)) {
                    let _ = host.events.send(event.to_string());
                }
            };
            let mut closed = false;
            loop {
                // Writing only fills str0m's buffer; the packets come out of the next poll.
                if let Some((_, channel)) = peer.room {
                    while let Some(data) = peer.queue.front() {
                        match peer.rtc.channel(channel).map(|mut line| line.write(false, data.as_bytes())) {
                            Some(Ok(true)) => {
                                peer.queued -= data.len();
                                peer.queue.pop_front();
                            }
                            Some(Ok(false)) => break,
                            _ => {
                                closed = true;
                                break;
                            }
                        }
                    }
                    if peer.closing.is_some_and(|at| now >= at) && peer.queue.is_empty() && !closed && !peer.hung_up {
                        peer.hung_up = true;
                        peer.rtc.direct_api().close_data_channel(channel);
                    }
                }
                match peer.rtc.poll_output() {
                    Ok(Output::Timeout(at)) => {
                        next = next.min(at);
                        break;
                    }
                    Ok(Output::Transmit(packet)) => {
                        let _ = self.socket.send_to(&packet.contents, packet.destination).await;
                    }
                    Ok(Output::Event(Event::ChannelOpen(channel, room))) if peer.room.is_none() => {
                        // Nobody runs this room right now: the device tries again later.
                        if !self.rooms.contains_key(&room) {
                            peer.hang_up();
                        }
                        peer.room = Some((room, channel));
                        peer.asked.clear();
                        tell(&peer.room, serde_json::json!({"type": "lan", "event": "open", "peer": id, "address": peer.address}));
                    }
                    Ok(Output::Event(Event::ChannelData(message))) => {
                        if message.data.len() > MAX_MESSAGE {
                            closed = true;
                        } else if &message.data[..] == b"ping" {
                            // ICE keeps answering for a line that is long gone, so devices ask the line itself.
                            peer.queued += 4;
                            peer.queue.push_back("pong".to_string());
                        } else if let Ok(data) = std::str::from_utf8(&message.data) {
                            tell(&peer.room, serde_json::json!({"type": "lan", "event": "message", "peer": id, "data": data}));
                        }
                    }
                    Ok(Output::Event(Event::ChannelClose(_) | Event::IceConnectionStateChange(IceConnectionState::Disconnected))) => closed = true,
                    Ok(Output::Event(_)) => {}
                    Err(_) => {
                        closed = true;
                        break;
                    }
                }
            }
            let unproven = !peer.admitted && now > peer.since + PROVE;
            let lingered = peer.closing.is_some_and(|at| now > at + LINGER);
            if closed || unproven || lingered || peer.queued > MAX_QUEUED || !peer.rtc.is_alive() {
                gone.push(id);
            }
        }
        for id in gone {
            self.remove(id);
        }
        next.max(now + Duration::from_millis(1))
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn keeps_its_identity_across_restarts() {
        let folder = std::env::temp_dir().join(format!("ms-lan-{}", uuid::Uuid::new_v4()));
        let path = folder.join("identity.json");
        let provider = str0m::crypto::from_feature_flags();
        let first = Identity::load(&path, &provider).unwrap();
        let second = Identity::load(&path, &provider).unwrap();
        assert_eq!((first.certificate, first.password), (second.certificate, second.password));
        let _ = std::fs::remove_dir_all(folder);
    }

    /// A device with the invitation, and every packet it sent: what someone in the same network could record.
    struct Device {
        rtc: Rtc,
        socket: UdpSocket,
        helper: SocketAddr,
        sent: Vec<Vec<u8>>,
        open: Option<ChannelId>,
        heard: Vec<String>,
    }

    impl Device {
        async fn new(access: &serde_json::Value) -> Self {
            let socket = UdpSocket::bind("127.0.0.1:0").await.unwrap();
            let helper = SocketAddr::from((Ipv4Addr::LOCALHOST, access["port"].as_u64().unwrap() as u16));
            let mut rtc = RtcConfig::new().set_crypto_provider(Arc::new(str0m::crypto::from_feature_flags())).build(Instant::now());
            rtc.add_local_candidate(Candidate::host(socket.local_addr().unwrap(), "udp").unwrap());
            rtc.add_remote_candidate(Candidate::host(helper, "udp").unwrap());
            let mut api = rtc.direct_api();
            api.set_ice_controlling(true);
            let text = |name: &str| access[name].as_str().unwrap().to_string();
            api.set_remote_ice_credentials(IceCreds { ufrag: text("ufrag"), pass: text("password") });
            api.set_remote_fingerprint(text("fingerprint").parse().unwrap());
            api.start_dtls(true).unwrap();
            api.start_sctp(true);
            api.create_data_channel(str0m::channel::ChannelConfig { label: "room".into(), ..Default::default() });
            Self { rtc, socket, helper, sent: Vec::new(), open: None, heard: Vec::new() }
        }

        async fn run(&mut self, time: Duration, done: impl Fn(&Self) -> bool) -> bool {
            let end = Instant::now() + time;
            let mut buffer = vec![0; 2000];
            while Instant::now() < end && !done(self) {
                let until = loop {
                    match self.rtc.poll_output().unwrap() {
                        Output::Timeout(at) => break at.min(end),
                        Output::Transmit(packet) => {
                            self.sent.push(packet.contents.to_vec());
                            self.socket.send_to(&packet.contents, self.helper).await.unwrap();
                        }
                        Output::Event(Event::ChannelOpen(channel, _)) => self.open = Some(channel),
                        Output::Event(Event::ChannelData(data)) => self.heard.push(String::from_utf8(data.data.to_vec()).unwrap()),
                        Output::Event(_) => {}
                    }
                };
                let input = match tokio::time::timeout_at(until.into(), self.socket.recv_from(&mut buffer)).await {
                    Ok(Ok((length, source))) => Input::Receive(
                        Instant::now(),
                        Receive { proto: Protocol::Udp, source, destination: self.socket.local_addr().unwrap(), contents: buffer[..length].try_into().unwrap() },
                    ),
                    _ => Input::Timeout(Instant::now()),
                };
                self.rtc.handle_input(input).unwrap();
            }
            done(self)
        }

        async fn answers(&mut self) -> bool {
            let (channel, before) = (self.open.unwrap(), self.heard.len());
            self.rtc.channel(channel).unwrap().write(false, b"ping").unwrap();
            self.run(Duration::from_secs(2), |device| device.heard.len() > before).await
        }
    }

    async fn usage(hub: &LanHub) -> (usize, usize) {
        let (answer, usage) = oneshot::channel();
        let _ = hub.running().await.unwrap().orders.send(Order::Usage { answer });
        let usage = usage.await.unwrap();
        (usage.admitted, usage.waiting)
    }

    fn command(action: &str, peer: Option<u64>) -> Command {
        Command::Lan { id: "1".into(), action: action.into(), room: Some("room".into()), peer, data: None }
    }

    async fn opened(events: &mut mpsc::UnboundedReceiver<String>) -> u64 {
        loop {
            let event: serde_json::Value = serde_json::from_str(&events.recv().await.unwrap()).unwrap();
            if event["event"] == "open" {
                return event["peer"].as_u64().unwrap();
            }
        }
    }

    #[tokio::test]
    async fn recorded_packets_open_nothing_and_take_no_place() {
        let folder = std::env::temp_dir().join(format!("ms-lan-{}", uuid::Uuid::new_v4()));
        let hub = LanHub::with_identity(0, folder.join("identity.json"));
        let (events, mut heard) = mpsc::unbounded_channel();
        hub.handle(1, &events, command("open", None)).await;
        let access = hub.running().await.unwrap().access;

        let mut device = Device::new(&access).await;
        assert!(device.run(Duration::from_secs(5), |device| device.open.is_some()).await);
        assert_eq!(usage(&hub).await, (0, 1));
        let peer = opened(&mut heard).await;
        hub.handle(1, &events, command("admit", Some(peer))).await;
        assert_eq!(usage(&hub).await, (1, 0));

        // While the device is connected: no new place, no answer to the listener, and the line stays with the device.
        let listener = UdpSocket::bind("127.0.0.1:0").await.unwrap();
        let recorded = device.sent.clone();
        let mut buffer = [0; 2000];
        for packet in &recorded {
            listener.send_to(packet, device.helper).await.unwrap();
        }
        assert!(tokio::time::timeout(Duration::from_millis(300), listener.recv_from(&mut buffer)).await.is_err());
        assert_eq!(usage(&hub).await, (1, 0));
        assert!(device.answers().await);

        // After it left.
        hub.handle(1, &events, command("drop", Some(peer))).await;
        device.run(Duration::from_secs(2), |_| false).await;
        assert_eq!(usage(&hub).await, (0, 0));
        for packet in &recorded {
            listener.send_to(packet, device.helper).await.unwrap();
        }
        assert!(tokio::time::timeout(Duration::from_millis(300), listener.recv_from(&mut buffer)).await.is_err());
        assert_eq!(usage(&hub).await, (0, 0));

        // Unused first packets, more than there are places: an invited device still gets in, and they end by themselves.
        for _ in 0..MAX_PEERS + 10 {
            let mut silent = Device::new(&access).await;
            silent.run(Duration::from_secs(1), |device| !device.sent.is_empty()).await;
        }
        assert_eq!(usage(&hub).await, (0, MAX_WAITING));
        let mut device = Device::new(&access).await;
        assert!(device.run(Duration::from_secs(5), |device| device.open.is_some()).await);
        let peer = opened(&mut heard).await;
        hub.handle(1, &events, command("admit", Some(peer))).await;
        device.run(PROVE + Duration::from_secs(2), |_| false).await;
        assert_eq!(usage(&hub).await, (1, 0));
        assert!(device.answers().await);
        let _ = std::fs::remove_dir_all(folder);
    }
}
