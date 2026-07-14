import http from 'http';

const port = Number(process.env.PORT || 3001);
const messages = new Map();
const users = new Map();
const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type, Authorization',
  'Access-Control-Max-Age': '86400'
};

const server = http.createServer((req, res) => {
  if (req.method === 'OPTIONS') {
    res.writeHead(204, { ...corsHeaders, 'Content-Length': '0' });
    res.end();
    return;
  }
  if (req.method === 'POST' && req.url === '/relay') {
    let body = '';
    req.on('data', (chunk) => { body += chunk; });
    req.on('end', async () => {
      try {
        const payload = JSON.parse(body);
        const roomId = payload.roomId || `${payload.from}:${payload.to}`;
        const key = `room:${roomId}`;
        const existing = messages.get(key) || [];
        existing.push(payload);
        messages.set(key, existing);
        if (payload.type === 'register') {
          users.set(payload.from, payload.user);
        }
        res.writeHead(200, { 'Content-Type': 'application/json', ...corsHeaders });
        res.end(JSON.stringify({ ok: true }));
      } catch (error) {
        res.writeHead(400, { 'Content-Type': 'application/json', ...corsHeaders });
        res.end(JSON.stringify({ ok: false, error: 'bad request' }));
      }
    });
    return;
  }
  if (req.method === 'GET' && req.url?.startsWith('/poll')) {
    const url = new URL(req.url, `http://localhost:${port}`);
    const roomId = url.searchParams.get('room');
    const key = roomId ? `room:${roomId}` : null;
    const queued = key ? (messages.get(key) || []) : [];
    if (key) messages.delete(key);
    res.writeHead(200, { 'Content-Type': 'application/json', ...corsHeaders });
    res.end(JSON.stringify({ items: queued }));
    return;
  }
  res.writeHead(200, { 'Content-Type': 'text/plain', ...corsHeaders });
  res.end('local relay is running');
});

server.listen(port, '0.0.0.0', () => {
  console.log(`relay listening on ${port}`);
});
