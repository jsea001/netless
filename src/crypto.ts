function arrayBufferToBase64(buffer: ArrayBuffer) {
  let binary = '';
  const bytes = new Uint8Array(buffer);
  const len = bytes.byteLength;
  for (let i = 0; i < len; i++) binary += String.fromCharCode(bytes[i]);
  return btoa(binary);
}

function base64ToArrayBuffer(base64: string) {
  const binary = atob(base64);
  const len = binary.length;
  const bytes = new Uint8Array(len);
  for (let i = 0; i < len; i++) bytes[i] = binary.charCodeAt(i);
  return bytes.buffer;
}

export async function generateEcdhKeypairJwk() {
  const kp = await crypto.subtle.generateKey({ name: 'ECDH', namedCurve: 'P-256' }, true, ['deriveKey']);
  const pub = await crypto.subtle.exportKey('jwk', kp.publicKey);
  const priv = await crypto.subtle.exportKey('jwk', kp.privateKey);
  return { publicJwk: pub, privateJwk: priv };
}

export async function importPublicKeyJwk(jwk: JsonWebKey) {
  return crypto.subtle.importKey('jwk', jwk, { name: 'ECDH', namedCurve: 'P-256' }, true, []);
}

export async function importPrivateKeyJwk(jwk: JsonWebKey) {
  return crypto.subtle.importKey('jwk', jwk, { name: 'ECDH', namedCurve: 'P-256' }, false, ['deriveKey']);
}

async function deriveAesKey(privateKey: CryptoKey, publicKey: CryptoKey) {
  return crypto.subtle.deriveKey({ name: 'ECDH', public: publicKey }, privateKey, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
}

export async function encryptForPeer(plainText: string, peerPublicJwk: JsonWebKey) {
  const peerPub = await importPublicKeyJwk(peerPublicJwk);
  const ephemeral = await crypto.subtle.generateKey({ name: 'ECDH', namedCurve: 'P-256' }, true, ['deriveKey']);
  const ephemeralPubJwk = await crypto.subtle.exportKey('jwk', ephemeral.publicKey);
  const aesKey = await deriveAesKey(ephemeral.privateKey, peerPub);
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const encoded = new TextEncoder().encode(plainText);
  const cipher = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, aesKey, encoded);
  return { ephemeralPublic: ephemeralPubJwk, iv: arrayBufferToBase64(iv.buffer), ciphertext: arrayBufferToBase64(cipher) };
}

export async function decryptFromPeer(payload: { ephemeralPublic: JsonWebKey; iv: string; ciphertext: string }, myPrivateJwk: JsonWebKey) {
  const ephPub = await importPublicKeyJwk(payload.ephemeralPublic);
  const myPriv = await importPrivateKeyJwk(myPrivateJwk);
  const aesKey = await deriveAesKey(myPriv, ephPub);
  const iv = base64ToArrayBuffer(payload.iv);
  const cipher = base64ToArrayBuffer(payload.ciphertext);
  const plain = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: new Uint8Array(iv) }, aesKey, cipher);
  return new TextDecoder().decode(plain);
}
