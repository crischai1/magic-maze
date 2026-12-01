# Hush Protocol

A silent, real-time co-op salvage game for 1–8 players in the browser.

Four drones are adrift on a derelict station. Everyone steers every drone, but the
seven controls (North, East, South, West, Scan, Conduit, Warp) are split across
the crew. Each hatch is keyed to one drone colour, and only that drone can Scan
through it to reveal the next module. Get each drone to the data core of its
own colour, then evacuate everyone to the shuttle before the power runs out. In most
missions comms are jammed: chat only opens for a few seconds when a drone taps a
power pylon. Pings (right-click / long-press) and nudges always work.

## Run it

```bash
python3 -m venv .venv
.venv/bin/pip install -e ".[dev]"
.venv/bin/python run.py          # http://localhost:5001  (PORT env var to change)
.venv/bin/python -m pytest       # tests
```

Each browser **tab** is its own player (identity lives in `sessionStorage`), so you can
test multiplayer with a few tabs. Refreshing a tab keeps your seat.

Production runs the same `run:app` under gunicorn with the eventlet worker
(`gunicorn --worker-class eventlet -w 1 run:app`). Keep it to one worker: game state
lives in memory.

## Missions

| Mission | Twist |
| --- | --- |
| Shakedown | Tutorial. Open comms, small station, lots of power. |
| Hush Protocol | The standard game. Comms only open at pylons. |
| Shift Change | Controls pass to the next crew member at every pylon (2+ players). |
| Blackout | Fog of war: you only see modules next to a drone. |
| Meltdown | Bigger station, less power, shorter comms windows. |

Missions are data in `app/engine/missions.py`. Add one by appending a `Mission(...)`.

## Layout

```
run.py                  eventlet monkey-patch + app entry point (run:app)
app/
  __init__.py           create_app()
  web.py                HTTP: /, /r/<code>, /api/rooms, /healthz
  realtime.py           Socket.IO events (join, start, act, chat, ping, nudge, ...)
  engine/               pure Python, no Flask, fully unit tested
    station.py          procedural 4x4 modules, door slots, conduits
    game.py             rules: actions, scanning, cores, alarm, power, win/loss
    roles.py            dealing the 7 controls among 1-8 players
    missions.py         mission catalogue
    rooms.py            rooms, host hand-off, reconnects, chat, spectators
  templates/            layout, landing page, room page (lobby + game)
  static/js/            board.js (canvas renderer), room.js (client), home.js
  static/css/app.css
tests/engine/           unit tests, socket tests, and a bot that wins 200 generated games
```

The server is authoritative: clients send intents (`act {action, drone}`) and get the
full room state back after every change. The power clock counts down locally between
updates, and a 4 Hz server loop ends the game when power runs out.
