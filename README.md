# volleyball-stats-backend

Node.js + Express backend for the volleyball tournament & live statistics
system described in the diploma. Implements:

- Session-based auth (express-session + Redis store) with RBAC
- FIVB-rules score aggregator (rotation, side-out, set/match end, sub limits)
- Polyglot persistence: MySQL (Sequelize) for relational data,
  MongoDB (Mongoose) for play-by-play rallies, Redis for sessions+cache
- Real-time scoreboard broadcast over Socket.IO

## Requirements (local)

- Node.js 20+, yarn
- MySQL 8 listening on 127.0.0.1:3306 (any user with CREATE DATABASE)
- MongoDB 7 listening on 127.0.0.1:27017
- Redis listening on 127.0.0.1:6379

(All running on this machine via Homebrew already; see `/opt/homebrew/bin`.)

## Setup

```bash
cp .env.example .env
yarn install
yarn seed       # creates database + admin@volleyball.local / Admin@123
yarn dev        # http://localhost:4000
```

## Tests

```bash
yarn test
```

The test suite focuses on the score aggregator (rotation, side-out,
set-end at 25/15 with 2-point margin, match-end best-of-5, FIVB sub limit).

## REST surface

| Method | Path | Auth |
|--------|------|------|
| `POST` | `/api/auth/login` | public |
| `POST` | `/api/auth/logout` | any |
| `GET`  | `/api/auth/me`    | auth |
| `POST` | `/api/admin/users` | ADMIN |
| `GET`  | `/api/admin/users` | ADMIN |
| `PATCH`| `/api/admin/users/:id/role` | ADMIN |
| `PATCH`| `/api/admin/users/:id/active` | ADMIN |
| `GET`  | `/api/tournaments` | public |
| `POST/PUT/DELETE` | `/api/tournaments[/:id]` | ADMIN |
| `GET`  | `/api/teams` | public |
| `POST/PUT/DELETE` | `/api/teams[/:id]` | ADMIN |
| `POST/PUT/DELETE` | `/api/teams/:id/players[/:playerId]` | auth |
| `GET`  | `/api/matches` | public |
| `GET`  | `/api/matches/:id` | public — full live scoreboard |
| `GET`  | `/api/matches/:id/play-by-play` | public |
| `POST` | `/api/matches` | ADMIN |
| `POST` | `/api/matches/:id/start` | STATS/ADMIN |
| `POST` | `/api/matches/:id/start-next-set` | STATS/ADMIN |
| `POST` | `/api/matches/:id/events` | STATS/ADMIN |
| `POST` | `/api/matches/:id/substitute` | STATS/ADMIN |
| `POST` | `/api/matches/:id/step-back` | STATS/ADMIN |

## Socket.IO

Clients call `socket.emit('match:subscribe', matchId)` to join a room and
receive `scoreboard:update` payloads.
