interface Props {
  offerCode: string;
  joinCode: string;
  peerName: string;
  status: string;
  onJoinCodeChange: (value: string) => void;
  onPeerNameChange: (value: string) => void;
  onConnect: () => void;
  onUseCode: () => void;
  onBack: () => void;
  showCodeHelp: boolean;
  internetReady: boolean;
  bluetoothReady: boolean;
}

export function ConnectionScreen(props: Props) {
  return (
    <section className="card">
      <div className="section-head">
        <div>
          <p className="eyebrow">Step 2</p>
          <h2>Connect another device</h2>
        </div>
        <button className="secondary" onClick={props.onBack}>Back</button>
      </div>
      <div className="row" style={{ marginTop: 8 }}>
        <span className="pill">{props.internetReady ? 'Internet fallback ready' : 'Nearby first'}</span>
        <span className="pill">{props.bluetoothReady ? 'Bluetooth available' : 'Bluetooth scan pending'}</span>
      </div>
      <div className="code-box">
        <label>Share this code with the other device</label>
        <textarea value={props.offerCode} readOnly />
        <div className="pill" style={{ marginTop: 8 }}>{props.status}</div>
        <button className="secondary" onClick={props.onUseCode}>Use a code instead</button>
        {props.showCodeHelp && (
          <>
            <input value={props.joinCode} onChange={(e) => props.onJoinCodeChange(e.target.value)} placeholder="Enter the other device’s code" />
            <input value={props.peerName} onChange={(e) => props.onPeerNameChange(e.target.value)} placeholder="Name this device" />
            <button onClick={props.onConnect}>Connect</button>
          </>
        )}
      </div>
    </section>
  );
}
