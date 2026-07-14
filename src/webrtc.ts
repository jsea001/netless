export type MessageHandler = (data: string) => void;

const TURN_URL = import.meta.env.VITE_TURN_URL as string | undefined;
const TURN_USERNAME = import.meta.env.VITE_TURN_USERNAME as string | undefined;
const TURN_CREDENTIAL = import.meta.env.VITE_TURN_CREDENTIAL as string | undefined;

const ICE_SERVERS: RTCIceServer[] = (() => {
  const list: RTCIceServer[] = [
    { urls: 'stun:stun.l.google.com:19302' },
    { urls: 'stun:stun1.l.google.com:19302' },
    { urls: 'stun:stun2.l.google.com:19302' },
    { urls: 'stun:stun3.l.google.com:19302' },
    { urls: 'stun:stun4.l.google.com:19302' }
  ];

  if (TURN_URL) {
    if (TURN_USERNAME && TURN_CREDENTIAL) {
      list.push({ urls: TURN_URL, username: TURN_USERNAME, credential: TURN_CREDENTIAL });
      console.info('TURN server configured. Using TURN + STUN for ICE negotiation.');
    } else {
      console.info('TURN URL is set but TURN username/credential are missing. Using STUN only.');
    }
  } else {
    console.info('TURN server not configured; using STUN only. LAN calls may still work, but internet NAT traversal may be limited.');
  }

  return list;
})();

function createPeerConnection() {
  return new RTCPeerConnection({
    iceServers: ICE_SERVERS,
    iceCandidatePoolSize: 10,
    bundlePolicy: 'max-bundle',
    rtcpMuxPolicy: 'require'
  });
}

export async function createOffer(handler: MessageHandler, localStream?: MediaStream) {
  const pc = createPeerConnection();
  const dc = pc.createDataChannel('chat');
  dc.onmessage = (ev) => handler(ev.data as string);

  pc.ondatachannel = (ev) => {
    const ch = ev.channel;
    ch.onmessage = (e) => handler(e.data as string);
  };

  if (localStream) {
    for (const track of localStream.getTracks()) pc.addTrack(track, localStream);
  }

  const offer = await pc.createOffer();
  await pc.setLocalDescription(offer);

  await waitForIceGatheringComplete(pc);

  return { sdp: pc.localDescription!.sdp!, pc, dc };
}

export async function acceptOfferAndCreateAnswer(offerSdp: string, handler: MessageHandler, localStream?: MediaStream) {
  const pc = createPeerConnection();
  pc.ondatachannel = (ev) => {
    const ch = ev.channel;
    ch.onmessage = (e) => handler(e.data as string);
  };

  const desc = { type: 'offer', sdp: offerSdp } as RTCSessionDescriptionInit;
  await pc.setRemoteDescription(desc);

  if (localStream) {
    for (const track of localStream.getTracks()) pc.addTrack(track, localStream);
  }

  const answer = await pc.createAnswer();
  await pc.setLocalDescription(answer);

  await waitForIceGatheringComplete(pc);

  return { sdp: pc.localDescription!.sdp!, pc };
}

export async function acceptAnswer(pc: RTCPeerConnection, answerSdp: string) {
  const desc = { type: 'answer', sdp: answerSdp } as RTCSessionDescriptionInit;
  await pc.setRemoteDescription(desc);
}

export async function waitForIceGatheringComplete(pc: RTCPeerConnection) {
  if (pc.iceGatheringState === 'complete') return;
  await new Promise<void>((resolve) => {
    const check = () => {
      if (pc.iceGatheringState === 'complete') {
        pc.removeEventListener('icegatheringstatechange', check);
        resolve();
      }
    };
    pc.addEventListener('icegatheringstatechange', check);
    pc.onicecandidate = (ev) => {
      if (!ev.candidate) resolve();
    };
  });
}
