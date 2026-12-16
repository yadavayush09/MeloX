MELOX — PREMIUM MUSIC APP
========================
A responsive music-player PWA with browser demo mode and an optional Node.js + SQLite backend.

QUICK START (BROWSER DEMO)
1. Extract this folder.
2. Open the folder in VS Code.
3. Install the Live Server extension.
4. Right-click index.html > Open with Live Server.
5. Play the included demo tracks. Use “Add music” to play a supported audio file in this browser session.

FULL-STACK MODE (SERVER ACCOUNTS + PERSISTENT LIBRARY)
Requirements: Node.js 20+ and npm.
1. Open this folder in a terminal.
2. Run: npm install
3. Copy .env.example to .env.
4. Set JWT_SECRET to a long random secret (32+ random characters for production).
5. Run: npm start
6. Open http://localhost:3000 (not the Live Server URL).
The server creates data/melox.sqlite automatically. Passwords are hashed with bcrypt. The app uses signed JWT sessions. Server mode supports account signup/login, user-specific likes, playlists, listening history, and uploading/playing personal audio files from the user's account.

FEATURES
- Premium responsive dark UI with neon-green accents and animated vinyl hero
- Five bundled short demo MP3 samples
- Search, mood filters, playback controls, shuffle/repeat, queue
- Liked Songs, playlists, recently played and keyboard shortcuts
- Add music from your device (MP3/WAV/OGG/M4A/AAC; 20 MB limit)
- Browser demo login/signup for Live Server
- Server-side authentication, hashed passwords, protected API and SQLite persistence in full-stack mode
- PWA manifest and service worker starter; API/private uploads are excluded from offline caching

IMPORTANT
- Live Server mode is a local demo. Its demo accounts and library live only in that browser and are not secure server accounts.
- Full-stack mode requires npm install and npm start. Never deploy with the example JWT secret.
- Before public launch, configure HTTPS, a strong JWT secret, persistent DB/upload storage, backups, upload quotas, monitoring and privacy/terms pages.
- The app does not include a commercial music catalogue. Only upload or stream music you own or are licensed to use. Included tracks are short demo samples.
- PWA install/offline behavior varies by browser and must be tested on localhost/HTTPS.
