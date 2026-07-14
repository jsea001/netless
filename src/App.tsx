import { useEffect, useRef, useState } from 'react';
import { openDB, type IDBPDatabase } from 'idb';
import QRCode from 'qrcode';
import { encryptForPeer, decryptFromPeer } from './crypto';
import { createOffer, acceptOfferAndCreateAnswer, acceptAnswer, type MessageHandler } from './webrtc';
import LocalTransport from './plugins/LocalTransport';
import { registerRelayUser, sendViaRelay, sendRelaySignal, pollRelaySignals, hasInternetAccess } from './relay';
import { WelcomeScreen } from './components/WelcomeScreen';
import { ConnectionScreen } from './components/ConnectionScreen';
import { ChatScreen } from './components/ChatScreen';

interface MessageRecord {
  id: string;
  peerId: string;
  text: string;
  sentAt: string;
  status: string;
  direction: 'out' | 'in';
  kind?: 'text' | 'voice';
  voiceBase64?: string;
  voiceDuration?: number;
}

interface PeerRecord {
  id: string;
  name: string;
  publicKey: string;
  lastSeen: string;
}

interface UserRecord {
  id: string;
  name: string;
  publicKey: string;
  privateKey: string;
}

interface ContactRecord {
  id: string;
  name: string;
  publicKey: string;
  lastSeen: string;
  transport: 'local' | 'internet';
}

const DB_NAME = 'lan-chat-db';
const DB_VERSION = 2;

async function openDb() {
  return openDB(DB_NAME, DB_VERSION, {
    upgrade(db) {
      const storeNames = ['users', 'peers', 'contacts', 'messages', 'callLogs', 'pendingOutbox'];
      for (const storeName of storeNames) {
        if (!db.objectStoreNames.contains(storeName)) {
          db.createObjectStore(storeName, { keyPath: 'id' });
        }
      }
    }
  });
}

async function ensureUser(db: IDBPDatabase) {
  let user = await db.get('users', 'self');
  if (!user) {
    // Ensure Web Crypto is available before generating keys
    if (!('crypto' in window) || !(crypto as any).subtle || typeof (crypto as any).subtle.generateKey !== 'function') {
      throw new Error('Web Crypto API (crypto.subtle) is unavailable in this context');
    }
    const keypair = await crypto.subtle.generateKey({ name: 'ECDH', namedCurve: 'P-256' }, true, ['deriveKey']);
    const publicKey = await crypto.subtle.exportKey('jwk', keypair.publicKey);
    const privateKey = await crypto.subtle.exportKey('jwk', keypair.privateKey);
    user = { id: 'self', name: 'Me', publicKey: JSON.stringify(publicKey), privateKey: JSON.stringify(privateKey) };
    await db.put('users', user);
  }
  return user as UserRecord;
}

function App() {
  const [messages, setMessages] = useState<MessageRecord[]>([]);
  const [status, setStatus] = useState('Open the app and connect to someone nearby');
  const [offerCode, setOfferCode] = useState('');
  const [joinCode, setJoinCode] = useState('');
  const [peerName, setPeerName] = useState('Nearby device');
  const [draft, setDraft] = useState('');
  const [isCalling, setIsCalling] = useState(false);
  const [isMuted, setIsMuted] = useState(false);
  const [callDuration, setCallDuration] = useState(0);
  const [callPhase, setCallPhase] = useState<'idle' | 'incoming' | 'connecting' | 'active'>('idle');
  const [user, setUser] = useState<UserRecord | null>(null);
  const [db, setDb] = useState<IDBPDatabase | null>(null);
  const [transportState, setTransportState] = useState({ bluetooth: 'checking', wifiDirect: 'checking' });
  const [screen, setScreen] = useState<'welcome' | 'connect' | 'chat'>('welcome');
  type ConnectionPhase = 'IDLE' | 'OFFERED' | 'ANSWERED' | 'CONNECTING' | 'ACTIVE' | 'CLOSED';
  const [connectionState, setConnectionState] = useState<'searching' | 'connected' | 'ready'>('searching');
  const [signalPhase, setSignalPhase] = useState<ConnectionPhase>('IDLE');
  const [showCodeHelp, setShowCodeHelp] = useState(false);
  const [theme, setTheme] = useState<'light' | 'dark' | 'system'>('system');
  const [shareCode, setShareCode] = useState('');
  const [hasHistory, setHasHistory] = useState(false);
  const [internetReady, setInternetReady] = useState(false);
  const [typing, setTyping] = useState(false);
  const [recording, setRecording] = useState(false);
  const [voiceTimer, setVoiceTimer] = useState(0);
  const pcRef = useRef<RTCPeerConnection | null>(null);
  const dcRef = useRef<RTCDataChannel | null>(null);
  const localStreamRef = useRef<MediaStream | null>(null);
  const remoteAudioRef = useRef<HTMLAudioElement | null>(null);
  const signalingRoomRef = useRef('');
  const isOffererRef = useRef(false);
  const pendingIceCandidatesRef = useRef<RTCIceCandidateInit[]>([]);
  const connectionReadyRef = useRef(false);
  const sessionIdRef = useRef<string | null>(null);
  const autoPairAttemptedRef = useRef(false);
  const cleanupTimeoutRef = useRef<number | null>(null);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const recorderStreamRef = useRef<MediaStream | null>(null);
  const voiceChunksRef = useRef<Blob[]>([]);
  const voiceTimerRef = useRef<number | null>(null);

  useEffect(() => {
    let cancelled = false;
    async function init() {
      try {
        const database = await openDb();
        if (cancelled) return;
        const userRecord = await ensureUser(database);
        setDb(database);
        setUser(userRecord);
        const storedMessages = await database.getAll('messages');
        const storedContacts = await database.getAll('contacts');
        setMessages(storedMessages as MessageRecord[]);
        const hasAnyHistory = (storedContacts as ContactRecord[]).length > 0 || (storedMessages as MessageRecord[]).length > 0;
        setHasHistory(hasAnyHistory);
        setStatus('Ready to connect');
      } catch (error) {
        console.error('Database initialization failed', error);
        if (!cancelled) {
          const msg = String((error as Error)?.message || error);
          if (msg.includes('Web Crypto API') || msg.includes('crypto.subtle') || msg.includes('unavailable')) {
            setStatus('Secure context required: open via https or localhost (Web Crypto unavailable).');
          } else {
            setStatus('Storage is unavailable. Reloading can fix it.');
          }
        }
      }
    }
    void init();
    return () => { cancelled = true; };
  }, []);

  useEffect(() => {
    const saved = localStorage.getItem('local-chat-theme');
    if (saved === 'light' || saved === 'dark' || saved === 'system') {
      setTheme(saved);
    }
  }, []);

  useEffect(() => {
    const resolvedTheme = theme === 'system' ? (window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light') : theme;
    document.documentElement.setAttribute('data-theme', resolvedTheme);
    localStorage.setItem('local-chat-theme', theme);
  }, [theme]);

  useEffect(() => {
    async function checkInternet() {
      const online = navigator.onLine;
      let reachable = false;
      try {
        const controller = new AbortController();
        const timer = window.setTimeout(() => controller.abort(), 1500);
        await fetch('https://1.1.1.1', { method: 'HEAD', mode: 'no-cors', signal: controller.signal });
        reachable = true;
        window.clearTimeout(timer);
      } catch {
        reachable = false;
      }
      setInternetReady(online && reachable);
    }
    void checkInternet();
    window.addEventListener('online', checkInternet);
    window.addEventListener('offline', checkInternet);
    return () => {
      window.removeEventListener('online', checkInternet);
      window.removeEventListener('offline', checkInternet);
    };
  }, []);

  useEffect(() => {
    if (!db || !user) return;
    const existingSharedCode = localStorage.getItem('local-chat-room-code');
    const code = existingSharedCode || `room-${Math.random().toString(36).slice(2, 8).toUpperCase()}`;
    signalingRoomRef.current = code;
    setOfferCode(code);
    setShareCode(code);
    setJoinCode(existingSharedCode ? code : '');
    if (!existingSharedCode) {
      localStorage.setItem('local-chat-room-code', code);
    }
    QRCode.toDataURL(code).then((url: string) => {
      const img = document.getElementById('qr-image') as HTMLImageElement | null;
      if (img) img.src = url;
    });
  }, [db, user]);

  useEffect(() => {
    async function probeTransport() {
      const next = { bluetooth: 'not available', wifiDirect: 'local network ready' } as typeof transportState;
      if ('bluetooth' in navigator) {
        try {
          const available = await (navigator as Navigator & { bluetooth?: { getAvailability: () => Promise<boolean> } }).bluetooth?.getAvailability?.();
          next.bluetooth = available ? 'ready' : 'not available';
        } catch {
          next.bluetooth = 'available when allowed';
        }
      }
      try {
        const info = await LocalTransport.checkBluetoothSupport();
        next.bluetooth = info.supported ? 'ready' : info.message;
        if (info.leSupported) next.bluetooth = 'ready';
      } catch {
        next.bluetooth = next.bluetooth === 'not available' ? 'not available' : next.bluetooth;
      }
      const native = typeof window !== 'undefined' && 'Capacitor' in window;
      next.wifiDirect = native ? 'android ready' : 'local network ready';
      setTransportState(next);
    }
    void probeTransport();
  }, []);

  useEffect(() => {
    if (!isCalling) {
      setCallDuration(0);
      return;
    }
    const timer = window.setInterval(() => setCallDuration((prev) => prev + 1), 1000);
    return () => window.clearInterval(timer);
  }, [isCalling]);

  useEffect(() => {
    if (screen !== 'connect') {
      autoPairAttemptedRef.current = false;
      return;
    }
    if (showCodeHelp) {
      autoPairAttemptedRef.current = false;
      return;
    }
    if (autoPairAttemptedRef.current) return;
    autoPairAttemptedRef.current = true;
    void handlePair();
  }, [screen, showCodeHelp]);

  const formatDuration = (seconds: number) => {
    const mins = Math.floor(seconds / 60).toString().padStart(2, '0');
    const secs = (seconds % 60).toString().padStart(2, '0');
    return `${mins}:${secs}`;
  };

  const saveMessage = async (record: MessageRecord) => {
    if (!db) return;
    try {
      await db.put('messages', record);
      setMessages((prev) => [...prev, record]);
      setHasHistory(true);
    } catch (error) {
      console.error('Unable to save message', error);
    }
  };

  const enqueuePending = async (pending: { id: string; messageId: string; text: string; createdAt: string }) => {
    if (!db) return;
    await db.put('pendingOutbox', pending);
  };

  const finalizeConnection = () => {
    if (connectionReadyRef.current) return;
    connectionReadyRef.current = true;
    setSignalPhase('ACTIVE');
    setConnectionState('connected');
    setScreen('chat');
    setStatus('Connected');
  };

  const resetConnectionSession = () => {
    sessionIdRef.current = null;
    pendingIceCandidatesRef.current = [];
    setSignalPhase('CLOSED');
    if (cleanupTimeoutRef.current) {
      window.clearTimeout(cleanupTimeoutRef.current);
      cleanupTimeoutRef.current = null;
    }
  };

  const drainPendingIceCandidates = async (pc: RTCPeerConnection) => {
    if (!pc.remoteDescription) return;
    const pending = [...pendingIceCandidatesRef.current];
    pendingIceCandidatesRef.current = [];
    for (const candidate of pending) {
      try {
        await pc.addIceCandidate(new RTCIceCandidate(candidate));
      } catch (error) {
        console.warn('Unable to apply queued ICE candidate', error);
      }
    }
  };

  const bindPeerConnection = (pc: RTCPeerConnection) => {
    pc.onconnectionstatechange = () => {
      if (pc.connectionState === 'connected') {
        finalizeConnection();
      } else if (pc.connectionState === 'connecting') {
        if (signalPhase === 'ANSWERED') {
          setSignalPhase('CONNECTING');
        }
        setConnectionState('searching');
        setStatus('Connecting…');
      } else if (pc.connectionState === 'failed' || pc.connectionState === 'disconnected' || pc.connectionState === 'closed') {
        if (signalPhase !== 'CLOSED') {
          resetConnectionSession();
          setConnectionState('ready');
          setStatus('Connection lost');
        }
      }
    };

    pc.oniceconnectionstatechange = () => {
      if (pc.iceConnectionState === 'connected' || pc.iceConnectionState === 'completed') {
        finalizeConnection();
      }
    };

    pc.onicecandidate = async (event) => {
      if (!event.candidate || !user || !signalingRoomRef.current) return;
      try {
        await sendRelaySignal(signalingRoomRef.current, user.id, {
          type: 'candidate',
          candidate: event.candidate.toJSON(),
          sessionId: sessionIdRef.current
        });
      } catch (error) {
        console.warn('Unable to relay ICE candidate', error);
      }
    };

    pc.ontrack = (event) => {
      if (event.streams?.[0] && remoteAudioRef.current) {
        remoteAudioRef.current.srcObject = event.streams[0];
      }
    };

    pc.ondatachannel = (event) => {
      const channel = event.channel;
      dcRef.current = channel;
      channel.onmessage = (ev) => {
        void onRtcMessage(ev.data as string);
      };
      channel.onopen = () => finalizeConnection();
    };
  };

  const onRtcMessage: MessageHandler = async (data) => {
    try {
      const parsed = JSON.parse(data);
      if (parsed && parsed.kind === 'voice' && parsed.base64) {
        const record: MessageRecord = { id: crypto.randomUUID(), peerId: 'peer-1', text: 'Voice note', sentAt: new Date().toISOString(), status: 'delivered', direction: 'in', kind: 'voice', voiceBase64: parsed.base64, voiceDuration: parsed.voiceDuration || 0 };
        await saveMessage(record);
        setStatus('A voice note arrived');
        return;
      }
      if (parsed && parsed.ephemeralPublic && parsed.iv && parsed.ciphertext && user) {
        const myPriv = JSON.parse(user.privateKey) as JsonWebKey;
        const plain = await decryptFromPeer(parsed, myPriv);
        const record: MessageRecord = { id: crypto.randomUUID(), peerId: 'peer-1', text: plain, sentAt: new Date().toISOString(), status: 'delivered', direction: 'in' };
        await saveMessage(record);
        setStatus('A fresh message arrived');
        return;
      }
    } catch (e) {
      // not JSON or decryption failed; fall back to plaintext
    }
    const record: MessageRecord = { id: crypto.randomUUID(), peerId: 'peer-1', text: data, sentAt: new Date().toISOString(), status: 'delivered', direction: 'in' };
    await saveMessage(record);
    setStatus('A new message came in');
  };

  const sendTextMessage = async (text: string) => {
    if (!db || !user) return;
    const record: MessageRecord = {
      id: crypto.randomUUID(),
      peerId: 'peer-1',
      text,
      sentAt: new Date().toISOString(),
      status: 'waiting',
      direction: 'out'
    };
    await saveMessage(record);
    setDraft('');
    setTyping(false);
    setStatus('Waiting to send');
    if (dcRef.current && dcRef.current.readyState === 'open') {
      try {
        const peer = await db.get('peers', 'peer-1');
        if (peer && peer.publicKey) {
          let peerPub: JsonWebKey;
          try { peerPub = JSON.parse(peer.publicKey); } catch { peerPub = peer.publicKey; }
          const payload = await encryptForPeer(record.text, peerPub as JsonWebKey);
          dcRef.current.send(JSON.stringify(payload));
        } else {
          dcRef.current.send(record.text);
        }
        await db.put('messages', { ...record, status: 'delivered-nearby' });
        setMessages((prev) => prev.map((m) => (m.id === record.id ? { ...m, status: 'delivered-nearby' } : m)));
        setStatus('Delivered nearby');
      } catch (e) {
        console.warn('send failed', e);
        await enqueuePending({ id: record.id, messageId: record.id, text: record.text, createdAt: new Date().toISOString() });
        setStatus('Sent — waiting for a connection');
      }
    } else if (hasInternetAccess() && internetReady) {
      try {
        await registerRelayUser(user.id, user.name);
        await sendViaRelay(user.id, 'peer-1', record.text);
        await db.put('messages', { ...record, status: 'sent-via-internet' });
        setMessages((prev) => prev.map((m) => (m.id === record.id ? { ...m, status: 'sent-via-internet' } : m)));
        setStatus('Sent via internet');
      } catch (e) {
        console.warn('relay failed', e);
        await enqueuePending({ id: record.id, messageId: record.id, text: record.text, createdAt: new Date().toISOString() });
        setStatus('Sent — waiting for a connection');
      }
    } else {
      await enqueuePending({ id: record.id, messageId: record.id, text: record.text, createdAt: new Date().toISOString() });
      setStatus('Sent — waiting for a connection');
    }
  };

  const handleSend = async () => {
    if (!draft.trim() || !db || !user) return;
    await sendTextMessage(draft.trim());
  };

  const blobToBase64 = (blob: Blob) => new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onloadend = () => resolve(reader.result as string);
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(blob);
  });

  const handleStartRecording = async () => {
    if (!navigator.mediaDevices?.getUserMedia) return;
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      recorderStreamRef.current = stream;
      const recorder = new MediaRecorder(stream);
      mediaRecorderRef.current = recorder;
      voiceChunksRef.current = [];
      recorder.ondataavailable = (event) => {
        if (event.data.size > 0) voiceChunksRef.current.push(event.data);
      };
      recorder.onstop = async () => {
        const blob = new Blob(voiceChunksRef.current, { type: 'audio/webm' });
        const base64 = await blobToBase64(blob);
        const record: MessageRecord = { id: crypto.randomUUID(), peerId: 'peer-1', text: 'Voice note', sentAt: new Date().toISOString(), status: 'waiting', direction: 'out', kind: 'voice', voiceBase64: base64, voiceDuration: voiceTimer };
        await saveMessage(record);
        if (dcRef.current && dcRef.current.readyState === 'open') {
          dcRef.current.send(JSON.stringify({ kind: 'voice', base64, voiceDuration: voiceTimer }));
          setStatus('Voice note sent');
        } else {
          setStatus('Voice note saved locally');
        }
        setRecording(false);
        setVoiceTimer(0);
        if (recorderStreamRef.current) {
          recorderStreamRef.current.getTracks().forEach((track) => track.stop());
          recorderStreamRef.current = null;
        }
      };
      recorder.start();
      setRecording(true);
      setVoiceTimer(0);
      if (voiceTimerRef.current) window.clearInterval(voiceTimerRef.current);
      voiceTimerRef.current = window.setInterval(() => {
        setVoiceTimer((prev) => prev + 1);
      }, 1000);
      setStatus('Recording…');
    } catch (error) {
      console.warn('Unable to start recording', error);
      setStatus('The microphone is unavailable');
    }
  };

  const handleStopRecording = () => {
    if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
      mediaRecorderRef.current.stop();
    }
    if (voiceTimerRef.current) {
      window.clearInterval(voiceTimerRef.current);
      voiceTimerRef.current = null;
    }
    setRecording(false);
  };

  const formatVoiceDuration = (seconds: number) => {
    const mins = Math.floor(seconds / 60).toString().padStart(2, '0');
    const secs = (seconds % 60).toString().padStart(2, '0');
    return `${mins}:${secs}`;
  };

  const playVoiceMessage = (message: MessageRecord) => {
    if (!message.voiceBase64) return;
    const audio = new Audio(message.voiceBase64);
    void audio.play().catch(() => {});
  };

  const waitForOfferSignal = async (roomId: string, timeoutMs = 15000) => {
    const startedAt = Date.now();
    while (Date.now() - startedAt < timeoutMs) {
      try {
        const incoming = await pollRelaySignals(roomId);
        const offerSignal = incoming.find((item) => item.type === 'offer' && item.sdp && typeof item.sessionId === 'string');
        if (offerSignal?.sdp) {
          return offerSignal as Record<string, unknown>;
        }
      } catch (error) {
        console.warn('Waiting for offer signal failed', error);
      }
      await new Promise((resolve) => window.setTimeout(resolve, 700));
    }
    return null;
  };

  const handlePair = async (codeOverride?: string) => {
    if (!db || !user) return;
    connectionReadyRef.current = false;
    pendingIceCandidatesRef.current = [];
    setConnectionState('searching');
    setScreen('connect');
    setStatus('Connecting…');

    try {
      if (signalPhase !== 'IDLE' && signalPhase !== 'CLOSED') {
        setStatus('Still connecting… try again in a moment');
        return;
      }

      const requestedCode = typeof codeOverride === 'string' ? codeOverride : joinCode;
      const roomId = (requestedCode || shareCode || signalingRoomRef.current).trim();
      const isJoining = Boolean(requestedCode.trim());
      signalingRoomRef.current = roomId;
      isOffererRef.current = !isJoining;
      sessionIdRef.current = crypto.randomUUID();
      setSignalPhase('IDLE');
      pendingIceCandidatesRef.current = [];

      const peer: PeerRecord = { id: 'peer-1', name: peerName || 'Nearby device', publicKey: roomId, lastSeen: new Date().toISOString() };
      await db.put('peers', peer);
      const contact: ContactRecord = { id: peer.id, name: peer.name, publicKey: peer.publicKey, lastSeen: peer.lastSeen, transport: internetReady ? 'internet' : 'local' };
      await db.put('contacts', contact);
      setHasHistory(true);

      if (isOffererRef.current) {
        const offerResult = await createOffer((data) => { void onRtcMessage(data); }, localStreamRef.current ?? undefined);
        pcRef.current = offerResult.pc;
        dcRef.current = offerResult.dc;
        bindPeerConnection(offerResult.pc);
        setSignalPhase('OFFERED');
        await sendRelaySignal(roomId, user.id, { type: 'offer', sdp: offerResult.sdp, sessionId: sessionIdRef.current });
        setStatus('Connecting…');
      } else {
        const offerSignal = await waitForOfferSignal(roomId);
        if (!offerSignal?.sdp || typeof offerSignal.sessionId !== 'string') {
          setStatus('Waiting for the other device…');
          return;
        }
        sessionIdRef.current = String(offerSignal.sessionId);
        setSignalPhase('OFFERED');
        const answerResult = await acceptOfferAndCreateAnswer(String(offerSignal.sdp || ''), (data) => { void onRtcMessage(data); }, localStreamRef.current ?? undefined);
        pcRef.current = answerResult.pc;
        bindPeerConnection(answerResult.pc);
        setSignalPhase('ANSWERED');
        await sendRelaySignal(roomId, user.id, { type: 'answer', sdp: answerResult.sdp, sessionId: sessionIdRef.current });
        await drainPendingIceCandidates(answerResult.pc);
        setStatus('Responding to the connection request…');
      }

      const pollForSignals = async () => {
        try {
          const incoming = await pollRelaySignals(roomId);
          for (const signal of incoming) {
            if (!signal || typeof signal !== 'object' || signal.from === user.id) continue;
            const type = String(signal.type || '');
            const sessionId = typeof signal.sessionId === 'string' ? signal.sessionId : null;
            if (!sessionId || sessionId !== sessionIdRef.current) continue;

            if (type === 'candidate' && signal.candidate) {
              const candidate = signal.candidate as RTCIceCandidateInit;
              if (signalPhase === 'ANSWERED' || signalPhase === 'CONNECTING' || signalPhase === 'ACTIVE') {
                if (pcRef.current) {
                  try {
                    await pcRef.current.addIceCandidate(new RTCIceCandidate(candidate));
                  } catch (error) {
                    console.warn('Unable to apply ICE candidate', error);
                  }
                }
              } else {
                pendingIceCandidatesRef.current.push(candidate);
              }
              continue;
            }

            if (type === 'offer' && !isOffererRef.current && signalPhase === 'IDLE') {
              sessionIdRef.current = sessionId;
              setSignalPhase('OFFERED');
              const answerResult = await acceptOfferAndCreateAnswer(String(signal.sdp || ''), (data) => { void onRtcMessage(data); }, localStreamRef.current ?? undefined);
              pcRef.current = answerResult.pc;
              bindPeerConnection(answerResult.pc);
              setSignalPhase('ANSWERED');
              await sendRelaySignal(roomId, user.id, { type: 'answer', sdp: answerResult.sdp, sessionId: sessionIdRef.current });
              await drainPendingIceCandidates(answerResult.pc);
              setStatus('Responding to the connection request…');
            }

            if (type === 'answer' && isOffererRef.current && signalPhase === 'OFFERED' && pcRef.current) {
              await acceptAnswer(pcRef.current, String(signal.sdp || ''));
              setSignalPhase('ANSWERED');
              await drainPendingIceCandidates(pcRef.current);
              setStatus('Connecting…');
            }
          }
        } catch (error) {
          console.warn('Signal poll failed', error);
        }
        if (!connectionReadyRef.current && signalPhase !== 'CLOSED') {
          window.setTimeout(pollForSignals, 1000);
        }
      };
      void pollForSignals();
    } catch (error) {
      console.error('Unable to store the paired device', error);
      setStatus('Connection setup needs a refresh');
    }
  };

  const handleStartCall = async () => {
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      localStreamRef.current = stream;
      setIsCalling(true);
      setCallPhase('connecting');
      setStatus('Setting up the call');

      if (pcRef.current) {
        for (const track of stream.getTracks()) {
          pcRef.current.addTrack(track, stream);
        }
        bindPeerConnection(pcRef.current);
      } else {
        const res = await createOffer(onRtcMessage, stream);
        pcRef.current = res.pc;
        dcRef.current = res.dc;
        bindPeerConnection(res.pc);
      }
      setCallPhase('active');
      try {
        await LocalTransport.requestBluetoothPermissions();
      } catch {
        // ignore permission bridge issues in browser
      }
    } catch (e) {
      console.error('getUserMedia failed', e);
      setStatus('The microphone is not ready');
    }
  };

  const handleAcceptIncoming = () => {
    setCallPhase('active');
    setIsCalling(true);
    setStatus('Call accepted');
  };

  const handleDeclineIncoming = () => {
    setCallPhase('idle');
    setIsCalling(false);
    setStatus('Call declined');
  };

  const toggleMute = () => {
    const next = !isMuted;
    setIsMuted(next);
    if (localStreamRef.current) {
      localStreamRef.current.getAudioTracks().forEach((track) => {
        track.enabled = !next;
      });
    }
    setStatus(next ? 'Microphone muted' : 'Microphone on');
  };

  const handleEndCall = async () => {
    setIsCalling(false);
    setCallPhase('idle');
    setStatus('Call ended');
    if (localStreamRef.current) {
      for (const t of localStreamRef.current.getTracks()) t.stop();
      localStreamRef.current = null;
    }
    if (pcRef.current) {
      try { pcRef.current.close(); } catch {};
      pcRef.current = null;
    }
    dcRef.current = null;
    setIsMuted(false);
  };

  return (
    <div className="app-shell">
      <div className="topbar card">
        <div>
          <p className="eyebrow">Netless — Offline • Nearby • Private</p>
          <h1>Netless</h1>
        </div>
        <div className="row">
          <div className="pill">{theme === 'system' ? 'Theme: system' : `Theme: ${theme}`}</div>
          <div className={`status-dot ${connectionState === 'connected' ? 'good' : connectionState === 'searching' ? 'searching' : 'idle'}`}>
            <span className="dot" />
            {connectionState === 'connected' ? 'Connected' : connectionState === 'searching' ? 'Looking for devices…' : 'Ready'}
          </div>
        </div>
      </div>

      {screen === 'welcome' && (
        <WelcomeScreen
          onStart={() => setScreen('connect')}
          onContinue={() => setScreen('chat')}
          hasHistory={hasHistory}
          status={status}
          connectionState={connectionState}
        />
      )}

      {screen === 'connect' && (
        <ConnectionScreen
          offerCode={offerCode}
          joinCode={joinCode}
          peerName={peerName}
          status={status}
          onJoinCodeChange={setJoinCode}
          onPeerNameChange={setPeerName}
          onConnect={() => void handlePair()}
          onUseCode={() => setShowCodeHelp((v) => !v)}
          onBack={() => setScreen('welcome')}
          showCodeHelp={showCodeHelp}
          internetReady={internetReady}
          bluetoothReady={transportState.bluetooth === 'ready'}
        />
      )}

      {screen === 'chat' && (
        <ChatScreen
          peerName={peerName}
          status={status}
          draft={draft}
          messages={messages}
          isMuted={isMuted}
          isCalling={isCalling}
          callDuration={callDuration}
          callPhase={callPhase}
          onChangeDevice={() => setScreen('connect')}
          onStartCall={handleStartCall}
          onAnswer={handleAcceptIncoming}
          onDecline={handleDeclineIncoming}
          onMute={toggleMute}
          onEndCall={handleEndCall}
          onDraftChange={(value) => {
            setDraft(value);
            setTyping(Boolean(value.trim()));
          }}
          onSend={handleSend}
          onSimulateCall={() => { setCallPhase('incoming'); setStatus('Someone is calling'); }}
          formatDuration={formatDuration}
          remoteAudioRef={remoteAudioRef}
          typing={typing}
          recording={recording}
          voiceTimer={voiceTimer}
          onStartRecording={handleStartRecording}
          onStopRecording={handleStopRecording}
          onPlayVoice={playVoiceMessage}
          formatVoiceDuration={formatVoiceDuration}
        />
      )}
    </div>
  );
}

export default App;
