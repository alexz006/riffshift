# Race server

The server calculates the race and sends its state to the clients. The client sends only the buttons and the steering.

- `sim.mjs`: the simulation. `npm run build:sim` in the `source` folder makes it from `source/src/sim`. Do not change this file manually.
- `match.mjs`: one race. It has the input queue, the autopilot, the events and the end of the race.
- `score.mjs`: the Quick Race awards for one race.
- `db.mjs`: the book of the players. It is an SQLite file with the nick, the points and the devices.
- `book.mjs`: the same book in a different thread. Thus a slow disk does not stop the races.
- `me.mjs`: `POST /me`, the profile and the code of the player.
- `table.mjs`: the points table.
- `net.mjs`: the sessions, the rooms by code, the race loop and WebSocket.
- `stand.mjs`: the local stand. It gives the project files and the race server on one port.

## How to start the server

Do these commands:

```
npm install
npm run stand            # http://127.0.0.1:18990
```

You can set the port and the delay: `node stand.mjs 18990 100 20`.

The tests are in `source/test`. To do the tests, do `npm test` in the `source` folder.

## Protocol, version 1

The format version `NET_V` and the simulation hash `SIM_HASH` are different values. The build calculates the hash from the source text of `source/src/sim` before minification.

The connection is a WebSocket on the address of the game. The client opens it after `POST /me` (refer to "Player profile"). The server gives 403 to an `Origin` that is not permitted.

These limits apply:

- A text message is JSON of a maximum of 4 kB.
- A binary message has a maximum of 64 bytes.
- A client can send a maximum of 80 messages each second.

If a client goes above a limit, the server closes the connection with code 1008. If a client sends a message that is not in the table, the server also closes the connection with code 1008.

### Client to server, JSON

| `t` | Fields | When |
|---|---|---|
| `hello` | `v`, `nick`, `token` (optional) | This is the first message. With `token`, the server gives the earlier session again. |
| `create` | | The player is not in a room. |
| `join` | `code` | The player is not in a room. Uppercase and lowercase letters in the code are equal. |
| `leave` | | The player is in a room. |
| `ready` | `on`: true or false | The player is in the lobby of the room. |
| `loaded` | `try`, `track`, `sim` | After `load`. The fields are the hash of the built track and the simulation hash. |
| `ping` | `n` | At all times. The answer is `pong` with the same `n`. |

A nick has 3 to 16 characters. It can contain Latin letters, digits, the space, `_` and `-`.

### Client to server, binary

The input packet contains these values in this sequence:

1. The race number (`run` from `start`).
2. The tick of the snapshot that the client has (uint32 LE, 0 if there is none).
3. The number of the first tick (uint32 LE).
4. Two bytes for each tick: the buttons and the steering (int8).

A packet contains 1 to 8 ticks. The client includes the latest ticks that the server did not apply. Thus the subsequent packet replaces a packet that did not arrive. The server ignores a packet of a different race.

### Server to client, JSON

| `t` | Fields | Meaning |
|---|---|---|
| `hi` | `v`, `id`, `nick`, `token`, `sim` | The server made the session or gave it again. |
| `err` | `code` | `version`, `nick`, `code`, `full`, `state` |
| `room` | `code`, `phase`, `try`, `left`, `seats`, `note` | The state of the room. `code: null` shows that the player is not in a room. |
| `load` | `try`, `planet`, `seed`, `len`, `wid` | Build the track and answer `loaded` in 20 s. |
| `start` | `try`, `run`, `planet`, `seed`, `len`, `wid`, `race`, `laps`, `level`, `types`, `bots`, `grid`, `slot`, `names` | The server made the race. The fields are the `raceMake` parameters and the slot of the player. `run` (1 to 255) is the number of the race of this player in the session. It identifies the snapshots and the input. |
| `end` | `try`, `result` | The result in the finish sequence: `slot`, `time` (-1 if there is no finish), `bot`, `nick`. |
| `pong` | `n` | The answer to `ping`. |

`phase` is `lobby`, `load` or `race`.

`left` is the number of milliseconds to the end of the ready minute. It is 0 when there is no ready minute.

`seats` contains `id`, `nick`, `state` (`lobby`, `load`, `race`, `wait`), `ready` and `on`. `on` shows if there is a connection.

`note: "load"` shows that no player loaded the track.

### Server to client, binary

The first byte is the type of the message.

| Type | Contents |
|---|---|
| 1, snapshot | Refer to "Snapshot" below. |
| 2, events | The race number (uint16), the tick (uint32) and the number of events. Then 10 bytes for each event: the type, the slot and the value (float64). The ID of an event is the race, the tick and the position in the message. |

#### Snapshot

A snapshot contains these values in this sequence:

1. The race number (byte).
2. The tick (uint32 LE).
3. The number of ticks from the base to this snapshot (uint16 LE, 0 if there is no base).
4. The number of the last applied input of the recipient (uint32 LE).
5. The length of the input queue of the recipient.
6. The buttons and the steering of each car.
7. The words of the network state that are different from the base.

The network state comes from `raceSaveQ`: the tick, some Float64 values as float32, and the other values without a change. `deltaPack` writes the different words as groups: the number of words to skip, the number of words, then the words.

The base is the snapshot whose tick the client gave in its input packet. The server and the client each keep the last 16 snapshots. A snapshot is approximately 1.3 kB. Without the base it is 22 kB.

#### Events

The events are final. They are: a wrecked car, a lap and a finish (`EV_WRECK`, `EV_LAP`, `EV_FINISH`).

## Room rules

- Quick Race and rooms draw from the same 72 circuits. A room with a fixed planet draws from its 12 layouts.
- `len` is an integer from −5 to 3 representing −30% to +50% in steps of 10% of the default lap. `wid` is an integer from −2 to 7 in steps of 2 m from a 16 m road. Quick Race and new rooms default to `len=-5` and `wid=7` (−30%, 30 m). Clients use the room settings for the preview and the server's load message for the race.
- The server prepares default circuits at startup. A worker builds custom circuits when the race enters the load phase. Up to 32 custom circuits are cached.
- Quick Race has a maximum of eight players and three laps. Veteran bots fill the free places.
- In all network races, the cars of the players and the bots have all upgrades: level III parts and all charges (`netDesc`). The Stallion has a fixed configuration.
- When all players are ready, the load starts immediately.
- When a minimum of half of the players are ready, a countdown of one minute starts.
- If no player is ready, the server cancels the countdown.
- With the bots off, a minimum of two ready players is necessary for the countdown and the start.
- If only one player is in the room, `ready` gets `err` with the code `duel`.
- If only one participant stays in the queue or at the end of the load, the server moves the room to the lobby with `note: "duel"`.
- From `NET_V = 3`, the server makes the start grid after the load. In `start`, the arrays `types`, `paints`, `bots`, `grid` and `names` have the same length as the number of cars in the race. The participants who confirmed the load come before the bots.
- The players who confirmed the track go into the race. The other players wait for the subsequent race.
- If a racer loses the connection, the car stays until the end of the race. The autopilot drives it. The racer comes back with `token`.
- The server deletes a room that has no connections.

## Lobby (stage 5)

### Client to server, JSON

| Message | Meaning |
|---|---|
| `create {open?, planet?, laps?, players?, level?, bots?, len?, wid?}` | `planet`: -1 (random) to 5. `laps`: 1, 3, 5 or 8. `players`: 2 to 8 places for persons. `level`: 0 to 2. `bots`: -1 (Auto, the default, fills the race to eight cars), 0 (Off) or 1 to 7 bots in the free places. |
| `set {...the same fields}` | The player who made the room changes it in the lobby before the minute starts. The server removes the ready mark of all players. |
| `quick {own?, leave?}` | Quick Race: the open standard lobby that has the most players. `own: true` makes a room for this player with bots. |
| `rooms` | The list of open rooms. |
| `car {type, paint}` | The car and the colour of the player. If the planet does not have this car, the server uses the nearest available car. |
| `ready {on: false}` in the queue | Cancel: the room goes from the queue to the lobby. |
| `nick {nick}` | The new nick of the session. An incorrect nick gets `err` `nick`. |

### Server to client, JSON

| Message | Meaning |
|---|---|
| `room` | More fields: `quick`, `set`, `planet`, `seed`, `queue` (the position in the queue, 0 if there is none). Each seat also has `car` and `paint`. `note`: `idle`, `cancel`, `load`, `version`. |
| `quick {code, people}` | The only quick room is in a race now. The player selects a place in it or a new race. |
| `rooms {list}` | A maximum of 30 open rooms: the code, the phase, the persons and the settings. |
| `watch {lap, laps, order}` | One time each second to the players who wait: the lap of the leader and the sequence of the cars. |
| `start` | One more field: `paints`. |

In the `queue` phase, there are more races than the limit (`races`, 10 by default). The room waits for its turn.

The server removes a player with `note: 'idle'` in these conditions:

- The player was not ready for 5 minutes.
- The player did not go into two starts one after the other.

## Unreliable channel (WebRTC)

When a WebRTC data channel (`ordered: false, maxRetransmits: 0`) is open, the snapshots and the input go through it. The lobby, the events and the result always go through WebSocket.

Without the channel, all data goes through WebSocket. This occurs when UDP is closed, when the browser does not have WebRTC, or when the server does not have `rtc`.

| Message | Meaning |
|---|---|
| client `rtc {sdp}` | The offer of the client after `hi`. Without `sdp`, the client stops the channel. It does this when it got no snapshots for one second. |
| server `rtc {sdp}`, `ice {cand, mid}` | The answer and the addresses of the server. |

To set the channel on the server, use `createNet({ rtc: true })` or `rtc: { ip, portRangeBegin, portRangeEnd, enableIceUdpMux }`. The server puts `ip` into the addresses. Use it when the server is behind NAT, or in Docker without the host network.

The `node-datachannel` package and an open UDP port are necessary.

## Lost connections and protection (stage 6)

### A racer without a connection

- The autopilot drives the car.
- The server keeps the place for 30 s (`LIMITS.reserve`).
- To come back, the client sends `hello` with the token.
- The server answers `hi` with a new token and the `room` field. A token operates only one time.
- Then the server sends `start` of the same race with the same slot.
- The game client comes back automatically. It tries each 1.5 s.

### No racer has a connection

- The race ticks stop and `room.paused` is true.
- When a racer comes back, the race continues from the same tick.
- When the reserve time of all racers ends, the server deletes the race without a result.
- The players who wait go to the lobby.
- The server deletes an empty room.

### A player who is not in a race

A player who waits, or a player in the lobby, loses the place and the session immediately when the connection breaks.

### Limits

- The total is a maximum of 400 connections and 200 rooms.
- One address can make a maximum of 8 connections each minute. More connections get 429.
- One address can make a maximum of 3 rooms each minute.
- One address can send a maximum of 5 incorrect codes each minute. More codes get `err limit`.
- The server reads the address from the socket. With `proxy: true`, it reads the address from the `X-Real-IP` header.
- `addr: false` removes the limits by address. The stand and the tests use it.

### Slow reader

When a client has 64 kB of data that the server did not send, the server does not send snapshots to it. After 5 s in this state, the server closes the connection with code 4002.

### Before a restart

`net.drain()` prevents new starts. `room.update` is true and the lobby shows "Server update · new races paused". The races in progress continue to their end. After the last race, the promise resolves.

### Close codes

| Code | Meaning |
|---|---|
| 1008 | The client did not obey the protocol or a limit. |
| 4001 | A new connection took the session. |
| 4002 | Slow reader. |
| 4003 | A new code signed out the device. |

## Player profile

There is no registration.

1. Before the connection, the page sends `POST /me` with JSON and the header `X-Rider: 1`.
2. The server examines `Origin` and answers `{earned, coded, tag}`.
3. `tag` identifies the device. The page sends it back in `code` and `claim`.

The device key is in the `__Host-rider` cookie (HttpOnly, Secure, SameSite=Strict). The database contains only the hash of the key.

| `op` | Meaning |
|---|---|
| `open` | The profile of this device. Without a cookie, the server makes a new profile. With an unknown cookie, the answer is 401 `out`. |
| `new` | A new profile that replaces a revoked profile. |
| `code {tag, coded}` | Make a new player code (26 characters). Only this answer shows it. The earlier code and the other devices stop. The server closes their connections with code 4003. |
| `top` | The points table: `{rows: [[nick, points]], place, mine}`, a maximum of 100 rows. The server does not make a profile. |
| `claim {code, tag, lose}` | Make this device a device of the owner of the code. If the earlier profile has points, `lose` must be equal to their number. If it is not equal, the answer is 409 `lose`. The code stays valid. One code can have a maximum of 10 devices. |

The server can refuse a request with these answers:

| Answer | Meaning |
|---|---|
| 403 `origin` | The `Origin` is not permitted, or the request does not have the `X-Rider: 1` header and the JSON content type. |
| 404 `code` | The code is not correct. |
| 409 `busy` | The device is in a race. |
| 409 `moved` | The page shows an old state. The answer contains the new state. |
| 503 `base` | The database is not available. |

Without a profile, `hello` gets `err` `profile`. When the database does not operate, `hello` gets `err` `base`. The session token operates only on the same device.

### Points

The server gives points in Quick Race rooms (`quick: true`). The player gets points for a finish without the autopilot. The autopilot can drive the car for a maximum of 10 s after the start.

The awards and the numbers are in `source/src/sim/awards.js`. They come from `achievment.xml` of rrr3d. The server gives each award one time in a race. A human player who gets a hit counts one time in a race.

These rules are different from rrr3d:

- The game gives points in races that are not in the campaign.
- "Survival" continues to the finish.
- The points are a threshold. The player does not spend them.

| Server message | Meaning |
|---|---|
| `hi` | One more field: `earned`. |
| `score {run, mask, points, earned, saved}` | The awards of the finish. The server sends them again if the player comes back before the end of the race. The bits of `mask` have the same sequence as `AWARDS`. `saved: false` shows that the database did not write them. |
| `me {earned}` | The points changed in a different tab or on a different device. |

The Stallion becomes available at `MUSTANG_POINTS` points. It is available in all network rooms. If the player does not have the right to it, `car` and `ready` get `err` `car`. If the same player comes in a second time, the answer is `err` `busy`.

### Database

- `DB` sets the file. In the image it is `/data/riders.db`. A volume is necessary.
- The server makes a copy in `backup` adjacent to the file one time each day. It also makes a copy before a change of `VERSION`.
- The server examines each copy. It keeps five copies and deletes the oldest copy.
- `VERSION` increases only if the earlier server cannot use the database. A new column or a new index does not change `VERSION`. The server adds them after it makes a copy.
- The server deletes empty profiles without a code after 90 days.
- If the database does not open, the server does not start.
- To measure the write speed of the server disk, do `node dbload.mjs /data`.

## Load

`node load.mjs <rooms> <racers> <waiting> <seconds> [laps]` starts this server in a child process, with players that have no graphics. It shows these values:

- The time of one turn of the loop.
- The late ticks.
- The fraction of a processor core.
- The memory.
- The traffic.

Do this only on a different computer. Do not do it on the live server.

`net.load()` gives the same loop counters to the host. `createNet({ races })` sets the maximum number of races at the same time. The default is 10.

## Service and container

`node main.mjs` starts the server as a service. The environment gives the settings:

| Setting | Meaning |
|---|---|
| `PORT`, `HOST` | The port and the address of the server. |
| `ORIGINS` | The permitted Origins, with commas between them. |
| `RACES` | The maximum number of races. |
| `PROXY=1` | The server reads the address of the player from `X-Real-IP`. |
| `RTC=1` | WebRTC is on. `RTC_PORT` sets one UDP port. `RTC_IP` sets the address that the server gives to the player. |

`GET /status` gives the number of rooms, the number of races and the time of one turn of the loop.

On SIGTERM, the server stops the races immediately and closes the connections with code 4004. The page then shows that the server restarts. The server completes the `/me` answers that it started. It writes the earned points to the database.

The `Dockerfile` builds an image with this entry point. Before the build of the image, do `npm run build:sim` in `source`.

To do a check of a server in operation, do `node ../source/test/rtc.test.mjs wss://<domain>/ws`.
