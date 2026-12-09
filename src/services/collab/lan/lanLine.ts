import type { RoomGreeting, RoomLine } from '../roomLine';

/** How to reach the Native Helper of the computer that runs the room. Part of the invitation. */
export interface LanAccess {
  addresses: string[];
  port: number;
  /** SHA-256 of its certificate: nobody else can pose as it. */ fingerprint: string;
  ufrag: string;
  password: string;
}
const OPEN_MS = 10_000,
  PING_MS = 4000,
  IPV4 = /^\d{1,3}(\.\d{1,3}){3}$/,
  TOKEN = /^[A-Za-z0-9]{4,64}$/,
  HASH = /^[0-9A-F]{64}$/;
const isAccess = ({ addresses, port, fingerprint, ufrag, password }: LanAccess): boolean =>
  addresses.length > 0 &&
  addresses.every(address => IPV4.test(address)) &&
  port > 0 &&
  port < 65_536 &&
  HASH.test(fingerprint) &&
  TOKEN.test(ufrag) &&
  TOKEN.test(password);

/** Letters, digits and `_` only, to travel in a link. */
export function encodeLanAccess({ addresses, port, fingerprint, ufrag, password }: LanAccess): string {
  return [addresses.map(address => address.replaceAll('.', '-')).join('~'), port, fingerprint, ufrag, password].join(
    '_',
  );
}
export function decodeLanAccess(text: string): LanAccess | null {
  const [addresses = '', port, fingerprint = '', ufrag = '', password = ''] = text.split('_');
  const access = {
    addresses: addresses.split('~').map(address => address.replaceAll('-', '.')),
    port: Number(port),
    fingerprint,
    ufrag,
    password,
  };
  return isAccess(access) ? access : null;
}
/** What the helper reports, checked. */
export function readLanAccess(answer: Record<string, unknown>): LanAccess | null {
  const { addresses, port, fingerprint, ufrag, password } = answer;
  if (!Array.isArray(addresses) || typeof fingerprint !== 'string') return null;
  const access = {
    addresses: addresses.map(String),
    port: Number(port),
    fingerprint: fingerprint
      .replace(/^sha-256 /i, '')
      .replaceAll(':', '')
      .toUpperCase(),
    ufrag: String(ufrag),
    password: String(password),
  };
  return isAccess(access) ? access : null;
}

/** The answer the helper would give; everything in it is known beforehand, so no server has to carry it. */
function helperDescription({ addresses, port, fingerprint, ufrag, password }: LanAccess): RTCSessionDescriptionInit {
  return {
    type: 'answer',
    sdp: [
      'v=0',
      'o=- 1 1 IN IP4 0.0.0.0',
      's=-',
      't=0 0',
      'a=ice-lite',
      'a=group:BUNDLE 0',
      `m=application ${port} UDP/DTLS/SCTP webrtc-datachannel`,
      `c=IN IP4 ${addresses[0]}`,
      'a=mid:0',
      `a=ice-ufrag:${ufrag}`,
      `a=ice-pwd:${password}`,
      `a=fingerprint:sha-256 ${fingerprint.match(/../g)!.join(':')}`,
      'a=setup:passive',
      'a=sctp-port:5000',
      'a=max-message-size:262144',
      ...addresses.map(
        (address, index) => `a=candidate:${index + 1} 1 udp ${2_130_706_431 - index * 256} ${address} ${port} typ host`,
      ),
      'a=end-of-candidates',
      '',
    ].join('\r\n'),
  };
}

/** Line to a room in the local network, without internet and without any server. */
export function dialLanRoom(roomId: string, access: LanAccess, greeting: RoomGreeting): RoomLine {
  const connection = new RTCPeerConnection(),
    channel = connection.createDataChannel(roomId);
  let ended = false,
    pings = 0;
  const line: RoomLine = {
    onopen: null,
    onmessage: null,
    onclose: null,
    send: data => {
      if (channel.readyState === 'open') channel.send(data);
      else end();
    },
    close: () => end(),
  };
  const timer = setTimeout(() => {
    if (channel.readyState !== 'open') end();
  }, OPEN_MS);
  // The connection itself stays `connected` when the helper restarted: ICE answers for lines that no longer exist.
  const pulse = setInterval(() => {
    if (channel.readyState !== 'open') return;
    if (pings++ > 1) end();
    else channel.send('ping');
  }, PING_MS);
  function end(): void {
    if (ended) return;
    ended = true;
    clearTimeout(timer);
    clearInterval(pulse);
    connection.close();
    queueMicrotask(() => line.onclose?.({}));
  }
  channel.onopen = () => {
    clearTimeout(timer);
    channel.send(JSON.stringify(greeting));
    line.onopen?.();
  };
  channel.onmessage = ({ data }) => {
    pings = 0;
    if (data === 'away') end();
    else if (data !== 'pong') line.onmessage?.({ data });
  };
  // `closing` already: the other end may be gone before it can finish closing.
  channel.onclose = end;
  channel.onclosing = end;
  connection.onconnectionstatechange = () => {
    if (connection.connectionState === 'failed') end();
  };
  void (async () => {
    await connection.setLocalDescription(await connection.createOffer());
    await connection.setRemoteDescription(helperDescription(access));
  })().catch(end);
  return line;
}
