require('dotenv').config();
const path = require('path');
const fs = require('fs');
const express = require('express');
const helmet = require('helmet');
const rateLimit = require('express-rate-limit');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const multer = require('multer');
const Database = require('better-sqlite3');

const app = express();
const PORT = Number(process.env.PORT || 3000);
const ROOT = __dirname;
const DATA_DIR = path.join(ROOT, 'data');
const UPLOAD_DIR = path.join(ROOT, 'uploads');
fs.mkdirSync(DATA_DIR, { recursive: true });
fs.mkdirSync(UPLOAD_DIR, { recursive: true });
if (process.env.NODE_ENV === 'production' && (!process.env.JWT_SECRET || process.env.JWT_SECRET.length < 32)) {
  throw new Error('Set JWT_SECRET to a random secret of at least 32 characters in production.');
}
const JWT_SECRET = process.env.JWT_SECRET || 'local-development-only-change-before-deploy-4b7c9e1a';
const db = new Database(path.join(DATA_DIR, 'melox.sqlite'));
db.pragma('journal_mode = WAL');
db.pragma('foreign_keys = ON');
db.exec(`
CREATE TABLE IF NOT EXISTS users (
 id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT NOT NULL, email TEXT NOT NULL UNIQUE,
 password_hash TEXT NOT NULL, created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE TABLE IF NOT EXISTS playlists (
 id INTEGER PRIMARY KEY AUTOINCREMENT, user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
 name TEXT NOT NULL, created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP, UNIQUE(user_id, name)
);
CREATE TABLE IF NOT EXISTS playlist_tracks (
 playlist_id INTEGER NOT NULL REFERENCES playlists(id) ON DELETE CASCADE,
 track_id TEXT NOT NULL, position INTEGER NOT NULL DEFAULT 0, PRIMARY KEY(playlist_id, track_id)
);
CREATE TABLE IF NOT EXISTS likes (
 user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
 track_id TEXT NOT NULL, created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
 PRIMARY KEY(user_id, track_id)
);
CREATE TABLE IF NOT EXISTS listening_history (
 id INTEGER PRIMARY KEY AUTOINCREMENT, user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
 track_id TEXT NOT NULL, played_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE TABLE IF NOT EXISTS uploads (
 id TEXT PRIMARY KEY, user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
 title TEXT NOT NULL, artist TEXT NOT NULL, filename TEXT NOT NULL UNIQUE, mime_type TEXT NOT NULL,
 size_bytes INTEGER NOT NULL, created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
`);

app.disable('x-powered-by');
app.use(helmet({ contentSecurityPolicy: false, crossOriginResourcePolicy: { policy: 'cross-origin' } }));
app.use(express.json({ limit: '100kb' }));
app.use(express.urlencoded({ extended: false, limit: '100kb' }));
// Serve only client assets. Never expose the SQLite DB, uploaded files, node_modules or server source.
app.get(['/', '/index.html'], (_req, res) => res.sendFile(path.join(ROOT, 'index.html')));
for (const dir of ['css', 'js', 'images', 'music']) app.use('/' + dir, express.static(path.join(ROOT, dir), { dotfiles: 'deny', fallthrough: true }));
app.get('/manifest.json', (_req, res) => res.sendFile(path.join(ROOT, 'manifest.json')));
app.get('/sw.js', (_req, res) => { res.setHeader('Service-Worker-Allowed', '/'); res.sendFile(path.join(ROOT, 'sw.js')); });
app.use(['/data', '/uploads', '/server.js', '/package.json', '/API_GUIDE.md', '/.env'], (_req, res) => res.sendStatus(404));
const authLimiter = rateLimit({ windowMs: 15 * 60 * 1000, limit: 30, standardHeaders: 'draft-7', legacyHeaders: false, message: { error: 'Too many attempts. Please wait a little and try again.' } });
const uploadLimiter = rateLimit({ windowMs: 60 * 60 * 1000, limit: 20, standardHeaders: 'draft-7', legacyHeaders: false });
const tracks = [
 { id:'midnight', title:'Midnight Dreams', artist:'MeloX Originals', file:'midnight-dreams.mp3', mood:'chill', color:0, desc:'Drift into the night' },
 { id:'chill', title:'Chill Vibes', artist:'MeloX Originals', file:'chill-vibes.mp3', mood:'chill', color:1, desc:'Take a breath, slow down' },
 { id:'summer', title:'Summer Nights', artist:'MeloX Originals', file:'summer-nights.mp3', mood:'energy', color:2, desc:'Golden hour on repeat' },
 { id:'city', title:'City Lights', artist:'MeloX Originals', file:'city-lights.mp3', mood:'focus', color:3, desc:'Find your late-night flow' },
 { id:'good', title:'Good Vibes', artist:'MeloX Originals', file:'good-vibes.mp3', mood:'energy', color:4, desc:'A little joy goes a long way' }
];
function tokenFor(user) { return jwt.sign({ sub: user.id, email: user.email }, JWT_SECRET, { expiresIn: '7d', issuer: 'melox' }); }
function auth(req, res, next) {
  const raw = req.headers.authorization || '';
  const token = raw.startsWith('Bearer ') ? raw.slice(7) : '';
  if (!token) return res.status(401).json({ error: 'Please log in to continue.' });
  try { const decoded = jwt.verify(token, JWT_SECRET, { issuer: 'melox' }); const user = db.prepare('SELECT id,name,email FROM users WHERE id=?').get(decoded.sub); if (!user) return res.status(401).json({ error: 'Account not found.' }); req.user = user; next(); }
  catch { return res.status(401).json({ error: 'Session expired. Please log in again.' }); }
}
function cleanString(value, max = 80) { return typeof value === 'string' ? value.trim().slice(0, max) : ''; }
function validTrack(id) { return tracks.some(t => t.id === id); }
function validTrackForUser(id, userId) { return validTrack(id) || !!db.prepare('SELECT 1 FROM uploads WHERE id=? AND user_id=?').get(id, userId); }
app.get('/api/health', (_req, res) => res.json({ ok: true, app: 'MeloX', mode: 'server', version: '1.0.0' }));
app.get('/api/tracks', (_req, res) => res.json({ tracks }));
app.post('/api/auth/signup', authLimiter, async (req, res) => {
  const name = cleanString(req.body.name, 50), email = cleanString(req.body.email, 254).toLowerCase(), password = typeof req.body.password === 'string' ? req.body.password : '';
  if (name.length < 2) return res.status(400).json({ error: 'Name must contain at least 2 characters.' });
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return res.status(400).json({ error: 'Enter a valid email address.' });
  if (password.length < 8) return res.status(400).json({ error: 'Use a password with at least 8 characters.' });
  if (password.length > 128) return res.status(400).json({ error: 'Password is too long.' });
  try {
    const hash = await bcrypt.hash(password, 12);
    const info = db.prepare('INSERT INTO users(name,email,password_hash) VALUES(?,?,?)').run(name, email, hash);
    const user = { id: Number(info.lastInsertRowid), name, email };
    res.status(201).json({ token: tokenFor(user), user });
  } catch (e) { if (String(e.code).includes('SQLITE_CONSTRAINT')) return res.status(409).json({ error: 'An account with that email already exists.' }); throw e; }
});
app.post('/api/auth/login', authLimiter, async (req, res) => {
  const email = cleanString(req.body.email, 254).toLowerCase(), password = typeof req.body.password === 'string' ? req.body.password : '';
  const record = db.prepare('SELECT * FROM users WHERE email=?').get(email);
  if (!record || !(await bcrypt.compare(password, record.password_hash))) return res.status(401).json({ error: 'Email or password is incorrect.' });
  const user = { id: record.id, name: record.name, email: record.email };
  res.json({ token: tokenFor(user), user });
});
app.get('/api/auth/me', auth, (req, res) => res.json({ user: req.user }));
app.get('/api/library', auth, (req, res) => {
  const liked = db.prepare('SELECT track_id FROM likes WHERE user_id=? ORDER BY created_at DESC').all(req.user.id).map(x => x.track_id);
  const playlists = db.prepare('SELECT id,name,created_at FROM playlists WHERE user_id=? ORDER BY created_at DESC').all(req.user.id).map(p => ({ ...p, tracks: db.prepare('SELECT track_id FROM playlist_tracks WHERE playlist_id=? ORDER BY position,id').all(p.id).map(x => x.track_id) }));
  const history = db.prepare('SELECT track_id,played_at FROM listening_history WHERE user_id=? ORDER BY id DESC LIMIT 30').all(req.user.id);
  res.json({ liked, playlists, history });
});
app.put('/api/library/likes/:trackId', auth, (req, res) => {
  const id = cleanString(req.params.trackId, 80); if (!validTrackForUser(id, req.user.id)) return res.status(404).json({ error: 'Track not found.' });
  const exists = db.prepare('SELECT 1 FROM likes WHERE user_id=? AND track_id=?').get(req.user.id, id);
  if (exists) db.prepare('DELETE FROM likes WHERE user_id=? AND track_id=?').run(req.user.id, id); else db.prepare('INSERT INTO likes(user_id,track_id) VALUES(?,?)').run(req.user.id, id);
  res.json({ trackId: id, liked: !exists });
});
app.post('/api/library/playlists', auth, (req, res) => {
  const name = cleanString(req.body.name, 32); if (name.length < 1) return res.status(400).json({ error: 'Enter a playlist name.' });
  try { const info = db.prepare('INSERT INTO playlists(user_id,name) VALUES(?,?)').run(req.user.id, name); res.status(201).json({ id: Number(info.lastInsertRowid), name, tracks: [] }); }
  catch (e) { if (String(e.code).includes('SQLITE_CONSTRAINT')) return res.status(409).json({ error: 'That playlist name already exists.' }); throw e; }
});
app.delete('/api/library/playlists/:id', auth, (req, res) => {
  const info = db.prepare('DELETE FROM playlists WHERE id=? AND user_id=?').run(Number(req.params.id), req.user.id);
  if (!info.changes) return res.status(404).json({ error: 'Playlist not found.' }); res.json({ ok: true });
});
app.post('/api/library/playlists/:id/tracks', auth, (req, res) => {
  const playlistId = Number(req.params.id), trackId = cleanString(req.body.trackId, 80);
  const playlist = db.prepare('SELECT id FROM playlists WHERE id=? AND user_id=?').get(playlistId, req.user.id);
  if (!playlist) return res.status(404).json({ error: 'Playlist not found.' });
  if (!validTrackForUser(trackId, req.user.id)) return res.status(404).json({ error: 'Track not found.' });
  db.prepare('INSERT OR IGNORE INTO playlist_tracks(playlist_id,track_id,position) VALUES(?,?,COALESCE((SELECT MAX(position)+1 FROM playlist_tracks WHERE playlist_id=?),0))').run(playlistId, trackId, playlistId);
  res.status(201).json({ ok: true });
});
app.delete('/api/library/playlists/:id/tracks/:trackId', auth, (req, res) => {
  const p = db.prepare('SELECT id FROM playlists WHERE id=? AND user_id=?').get(Number(req.params.id), req.user.id);
  if (!p) return res.status(404).json({ error: 'Playlist not found.' });
  db.prepare('DELETE FROM playlist_tracks WHERE playlist_id=? AND track_id=?').run(p.id, cleanString(req.params.trackId, 80)); res.json({ ok: true });
});
app.post('/api/library/history', auth, (req, res) => {
  const id = cleanString(req.body.trackId, 80); if (!validTrackForUser(id, req.user.id)) return res.status(404).json({ error: 'Track not found.' });
  db.prepare('INSERT INTO listening_history(user_id,track_id) VALUES(?,?)').run(req.user.id, id);
  db.prepare('DELETE FROM listening_history WHERE user_id=? AND id NOT IN (SELECT id FROM listening_history WHERE user_id=? ORDER BY id DESC LIMIT 100)').run(req.user.id, req.user.id);
  res.status(201).json({ ok: true });
});
const maxBytes = Math.max(1, Math.min(100, Number(process.env.MAX_UPLOAD_MB || 20))) * 1024 * 1024;
const storage = multer.diskStorage({ destination: (_req, _file, cb) => cb(null, UPLOAD_DIR), filename: (_req, file, cb) => cb(null, `${Date.now()}-${require('crypto').randomBytes(8).toString('hex')}${path.extname(file.originalname).toLowerCase()}`) });
const upload = multer({ storage, limits: { fileSize: maxBytes, files: 1 }, fileFilter: (_req, file, cb) => {
  const ext = path.extname(file.originalname).toLowerCase(); const okExt = ['.mp3','.wav','.ogg','.m4a','.aac'].includes(ext); const okMime = ['audio/mpeg','audio/mp3','audio/wav','audio/x-wav','audio/ogg','audio/mp4','audio/aac','application/octet-stream'].includes(file.mimetype);
  cb(okExt && okMime ? null : new Error('Upload an MP3, WAV, OGG, M4A, or AAC audio file.'), okExt && okMime);
}});
app.post('/api/uploads', auth, uploadLimiter, (req, res) => {
  upload.single('audio')(req, res, err => {
    if (err) return res.status(err.code === 'LIMIT_FILE_SIZE' ? 413 : 400).json({ error: err.message || 'Upload failed.' });
    if (!req.file) return res.status(400).json({ error: 'Choose an audio file first.' });
    const title = cleanString(req.body.title || path.parse(req.file.originalname).name, 80) || 'Untitled track';
    const artist = cleanString(req.body.artist || req.user.name, 80) || 'Unknown artist';
    const id = `upload-${require('crypto').randomBytes(8).toString('hex')}`;
    db.prepare('INSERT INTO uploads(id,user_id,title,artist,filename,mime_type,size_bytes) VALUES(?,?,?,?,?,?,?)').run(id, req.user.id, title, artist, req.file.filename, req.file.mimetype, req.file.size);
    res.status(201).json({ id, title, artist, url: `/api/uploads/${id}/audio`, sizeBytes: req.file.size });
  });
});
app.get('/api/uploads', auth, (req, res) => res.json({ uploads: db.prepare('SELECT id,title,artist,size_bytes,created_at FROM uploads WHERE user_id=? ORDER BY created_at DESC').all(req.user.id).map(x => ({ id:x.id,title:x.title,artist:x.artist,sizeBytes:x.size_bytes,createdAt:x.created_at,url:`/api/uploads/${x.id}/audio` })) }));
app.get('/api/uploads/:id/audio', auth, (req, res) => {
  const track = db.prepare('SELECT * FROM uploads WHERE id=? AND user_id=?').get(cleanString(req.params.id, 80), req.user.id);
  if (!track) return res.status(404).json({ error: 'Uploaded track not found.' });
  res.type(track.mime_type); res.sendFile(path.join(UPLOAD_DIR, track.filename));
});
app.delete('/api/uploads/:id', auth, (req, res) => {
  const track = db.prepare('SELECT * FROM uploads WHERE id=? AND user_id=?').get(cleanString(req.params.id, 80), req.user.id);
  if (!track) return res.status(404).json({ error: 'Uploaded track not found.' });
  db.prepare('DELETE FROM uploads WHERE id=?').run(track.id); try { fs.unlinkSync(path.join(UPLOAD_DIR, track.filename)); } catch {}
  res.json({ ok: true });
});
app.use('/api', (err, _req, res, _next) => { console.error(err); res.status(500).json({ error: 'Something went wrong. Please try again.' }); });
app.get('*', (req, res) => { if (req.path.startsWith('/api/')) return res.status(404).json({ error: 'API endpoint not found.' }); res.sendFile(path.join(ROOT, 'index.html')); });
app.listen(PORT, () => console.log(`MeloX is running at http://localhost:${PORT}`));
