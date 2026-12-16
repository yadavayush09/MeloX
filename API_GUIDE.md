# MeloX API guide

Base URL in full-stack mode: `http://localhost:3000/api`

## Public
- `GET /health` — server health
- `GET /tracks` — bundled demo-track metadata
- `POST /auth/signup` — `{ "name": "Listener", "email": "listener@example.com", "password": "at-least-8-characters" }`
- `POST /auth/login` — `{ "email": "listener@example.com", "password": "..." }`

Signup/login returns `{ token, user }`. Send `Authorization: Bearer <token>` to protected routes.

## Authenticated
- `GET /auth/me` — current user
- `GET /library` — likes, playlists and listening history
- `PUT /library/likes/:trackId` — toggle a like
- `POST /library/playlists` — `{ "name": "Night Drive" }`
- `DELETE /library/playlists/:id`
- `POST /library/playlists/:id/tracks` — `{ "trackId": "midnight" }`
- `DELETE /library/playlists/:id/tracks/:trackId`
- `POST /library/history` — `{ "trackId": "midnight" }`
- `GET /uploads` — list the current user's uploads
- `POST /uploads` — multipart form with `audio` file and optional `title`, `artist`
- `GET /uploads/:id/audio` — stream a private uploaded file (Bearer token required)
- `DELETE /uploads/:id` — delete an uploaded file

Supported bundled IDs: `midnight`, `chill`, `summer`, `city`, `good`.
