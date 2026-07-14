const DEFAULT_RELAY_URL = typeof window !== 'undefined'
  ? (import.meta.env.VITE_RELAY_URL || '')
  : (import.meta.env.VITE_RELAY_URL || 'http://127.0.0.1:3001');

export async function registerRelayUser(userId: string, userName: string) {
  await fetch(`${DEFAULT_RELAY_URL}/relay`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ type: 'register', from: userId, to: userId, user: { id: userId, name: userName } })
  });
}

export async function sendViaRelay(from: string, to: string, message: string) {
  await fetch(`${DEFAULT_RELAY_URL}/relay`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ type: 'message', from, to, text: message, sentAt: new Date().toISOString() })
  });
}

export async function sendRelaySignal(roomId: string, from: string, payload: Record<string, unknown>) {
  const res = await fetch(`${DEFAULT_RELAY_URL}/relay`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ roomId, from, sentAt: new Date().toISOString(), ...payload })
  });
  return res.json();
}

export async function pollRelaySignals(roomId: string) {
  const url = `${DEFAULT_RELAY_URL}/poll?room=${encodeURIComponent(roomId)}`;
  const res = await fetch(url);
  const json = await res.json();
  return (json.items || []) as Array<Record<string, unknown>>;
}

export function hasInternetAccess() {
  return typeof navigator !== 'undefined' && navigator.onLine;
}
