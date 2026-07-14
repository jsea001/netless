# fix-https-secure-context

This project requires a secure context for Web Crypto and WebRTC to work correctly on networked devices.

## What was fixed

- `vite.config.ts` and `vite.config.js` were configured with `server.https = true`.
- `vite-plugin-mkcert` was added to generate local HTTPS certificates for development.
- The Vite dev server now serves over `https://` on both `localhost` and the local network address.

## How to use

1. Start the dev server from the workspace root:
   ```bash
   npm run dev -- --host
   ```
2. Open the HTTPS URL shown in the terminal, for example:
   - `https://localhost:5175/`
   - `https://<local-ip>:5175/`
3. Accept the local certificate warning once in the browser.

## Why this matters

Browsers require HTTPS or localhost for:

- `crypto.subtle.generateKey`
- `RTCPeerConnection` with network ICE candidates
- WebRTC data channels and audio streams across devices

## Notes

- If TURN credentials are not configured, the app still uses STUN only.
- The project was updated to use a shared ICE server list and a connection phase state machine.
