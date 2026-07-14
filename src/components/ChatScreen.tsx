import React from 'react';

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

interface Props {
  peerName: string;
  status: string;
  draft: string;
  messages: MessageRecord[];
  isMuted: boolean;
  isCalling: boolean;
  callDuration: number;
  callPhase: 'idle' | 'incoming' | 'connecting' | 'active';
  onChangeDevice: () => void;
  onStartCall: () => void;
  onAnswer: () => void;
  onDecline: () => void;
  onMute: () => void;
  onEndCall: () => void;
  onDraftChange: (value: string) => void;
  onSend: () => void;
  onSimulateCall: () => void;
  formatDuration: (seconds: number) => string;
  remoteAudioRef: React.RefObject<HTMLAudioElement>;
  typing: boolean;
  recording: boolean;
  voiceTimer: number;
  onStartRecording: () => void;
  onStopRecording: () => void;
  onPlayVoice: (message: MessageRecord) => void;
  formatVoiceDuration: (seconds: number) => string;
}

export function ChatScreen(props: Props) {
  return (
    <>
      <section className="card call-card">
        <div className="section-head">
          <div>
            <p className="eyebrow">Conversation</p>
            <h2>{props.peerName}</h2>
          </div>
          <div className="row">
            <button className="secondary" onClick={props.onChangeDevice}>Change device</button>
            <button onClick={props.onStartCall}>Call</button>
          </div>
        </div>
        {props.callPhase === 'incoming' && (
          <div className="incoming-call">
            <h3>Someone is calling</h3>
            <div className="row">
              <button onClick={props.onAnswer}>Answer</button>
              <button className="secondary" onClick={props.onDecline}>Decline</button>
            </div>
          </div>
        )}
        <div className="row" style={{ marginTop: 8 }}>
          <button className="secondary" onClick={props.onMute}>{props.isMuted ? 'Unmute' : 'Mute'}</button>
          <button className="secondary" onClick={props.onSimulateCall}>Simulate call</button>
          <button className="danger" onClick={props.onEndCall}>End</button>
        </div>
        <div className="pill">{props.formatDuration(props.callDuration)}</div>
        <audio ref={props.remoteAudioRef} autoPlay hidden={false} />
      </section>

      <section className="card chat-card">
        <div className="section-head">
          <h2>{props.peerName}</h2>
          <div className="pill">{props.status}</div>
        </div>
        <div className="message-list">
          {props.messages.map((message) => (
            <div key={message.id} className={`message-bubble ${message.direction === 'out' ? 'outgoing' : 'incoming'}`}>
              {message.kind === 'voice' ? (
                <button className="voice-bubble" onClick={() => props.onPlayVoice(message)}>
                  <span>▶</span>
                  <span>{props.formatVoiceDuration(message.voiceDuration || 0)}</span>
                </button>
              ) : (
                <div className="message-text">{message.text}</div>
              )}
              <div className="message-meta">{message.status} • {new Date(message.sentAt).toLocaleString()}</div>
            </div>
          ))}
          {props.typing && (
            <div className="message-bubble incoming typing">
              <span className="typing-dot" />
              <span className="typing-dot" />
              <span className="typing-dot" />
            </div>
          )}
        </div>
        <div className="composer">
          <textarea value={props.draft} onChange={(e) => props.onDraftChange(e.target.value)} placeholder="Write a message" />
          <div className="row" style={{ marginTop: 12 }}>
            <button className="secondary" onClick={props.recording ? props.onStopRecording : props.onStartRecording}>
              {props.recording ? `Stop • ${props.formatVoiceDuration(props.voiceTimer)}` : 'Voice note'}
            </button>
            <button onClick={props.onSend}>Send</button>
          </div>
        </div>
        {props.messages.length === 0 && <p className="small">No messages yet. Start with a hello.</p>}
      </section>
    </>
  );
}
