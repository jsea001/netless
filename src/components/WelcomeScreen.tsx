interface Props {
  onStart: () => void;
  onContinue?: () => void;
  hasHistory?: boolean;
  status?: string;
  connectionState?: 'searching' | 'connected' | 'ready';
}

export function WelcomeScreen(props: Props) {
  const liveVariant = props.connectionState === 'connected' ? 'good' : props.connectionState === 'searching' ? 'searching' : 'idle';
  return (
    <section className="card onboarding-card">
      <div className="welcome-head">
        <div>
          <p className="eyebrow">Netless — Offline • Nearby • Private</p>
          <h2>Talk to the people around you</h2>
        </div>
      </div>
      <p className="trust-line">No accounts. No servers. Your messages never leave your devices unless you choose to send them further.</p>
      <div className="connect-visual" aria-hidden="true">
        <svg viewBox="0 0 280 140" role="presentation">
          <rect className="pulse" x="48" y="54" width="184" height="32" rx="16" />
          <circle className="device-icon" cx="68" cy="70" r="20" />
          <rect className="device-icon" x="58" y="28" width="20" height="24" rx="4" />
          <rect className="device-icon" x="46" y="34" width="44" height="26" rx="8" />
          <circle className="device-icon" cx="212" cy="70" r="20" />
          <rect className="device-icon" x="202" y="28" width="20" height="24" rx="4" />
          <rect className="device-icon" x="190" y="34" width="44" height="26" rx="8" />
          <path className="connect-line" d="M88 70h104" />
          <circle className="spark" cx="102" cy="70" r="4" />
          <circle className="spark" cx="178" cy="70" r="4" />
        </svg>
      </div>
      <div className={`status-dot welcome-status-pill ${liveVariant}`}>
        <span className="dot" />
        <span>{props.status || (props.connectionState === 'connected' ? 'Connected' : props.connectionState === 'searching' ? 'Looking for devices…' : 'Ready to connect')}</span>
      </div>
      <p className="range-line">Works directly with people close by, and can reach further with help from other nearby devices.</p>
      <div className="stack">
        <div className="hint">1. Connect another device with the shared code</div>
        <div className="hint">2. Start chatting or calling</div>
        <div className="hint">3. The app stores your messages locally and keeps the connection simple</div>
      </div>
      <div className="row welcome-actions">
        <button onClick={props.onStart}>Get started</button>
        {props.hasHistory && props.onContinue ? <button className="secondary" onClick={props.onContinue}>Continue to your chats</button> : null}
      </div>
    </section>
  );
}
