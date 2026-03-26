# Terminal Town

A pixel-art RPG that turns your running processes into citizens of a living town. Every terminal, Claude Code instance, dev server, and Docker container becomes a character walking around a procedurally generated world — named after your actual projects.

![Terminal Town](https://img.shields.io/badge/style-pixel%20art-brightgreen) ![Python](https://img.shields.io/badge/python-3.11+-blue) ![License](https://img.shields.io/badge/license-MIT-yellow)

## Quick Start

```bash
# Clone
git clone https://github.com/ciobabogdan/terminal-town.git
cd terminal-town

# Install (pick one)
pip install psutil aiohttp
# or with uv:
uv sync

# Run
python town.py
# or with uv:
uv run python town.py
```

Your browser opens automatically to `http://localhost:8742`. That's it.

## What You'll See

- **Buildings** named after your real projects (auto-detected from process working directories)
- **Citizens** representing your processes: Claude = wizard, Uvicorn = orange hard-hat, Next.js = server worker, Terminal = green villager, Docker = sailor
- **Weather** that reflects your system load (calm = low CPU, rain = busy, lightning = overloaded)
- **Seasons** that match the real calendar (snow in winter, falling leaves in fall, flowers in spring)
- **Day/night cycle** based on your actual clock

## Controls

| Key | Action |
|-----|--------|
| `WASD` / Arrows | Pan the map |
| `Ctrl + Scroll` | Zoom in/out |
| `Tab` | Cycle through citizens |
| `/` | Search citizens by name, project, or type |
| `Enter` | Go to selected citizen's terminal |
| `P` | Screenshot (saves PNG) |
| `N` | Town Newspaper (generated headlines) |
| `D` | Stats Dashboard (sparkline charts) |
| `T` | Process Family Tree |
| `Q` | QR Code for mobile spectate |
| `Esc` | Close overlays |
| **Click** | Select a citizen |
| **Drag** | Pan the map |

## Citizen Panel (click a character)

- **[ Go To ]** — Switches to the actual terminal tab where that process runs (macOS Terminal.app & iTerm2)
- **[ Shell ]** — Opens a live web terminal in that project's directory
- **[ Logs ]** — Opens a terminal with `tail -f *.log`
- **[ Battle ]** — RPG-style battle against another citizen (cosmetic, no processes harmed)
- **[ Banish ]** — Kills the process with a dramatic animation

## Features

### Game Systems
- **Achievements** — 14 unlockable achievements (Night Owl, Full Stack, Marathon, AI Uprising, etc.) — click the star in the top bar
- **Reputation** — Town reputation score that rises with uptime and drops on crashes
- **Quests** — Live quest log with alerts (Ghost Port, Memory Hog) and story quests with progress bars (Docker Uprising, Full Stack Hero)
- **Battles** — Turn-based combat with attacks like "Neural Blast", "Fork Bomb", "Stack Overflow"
- **Graveyard** — Killed processes get tombstones with epitaphs ("Recursed too deep", "502 Bad Gateway to heaven")
- **Chiptune Music** — Procedural soundtrack that changes with time of day (click the music note)
- **Voice Lines** — Citizens speak when clicked (Web Speech API)

### Visual
- **Weather system** — Clear/cloudy/rain/storm based on CPU load
- **Building smoke** — Active server buildings emit smoke proportional to CPU
- **Connection lines** — Glowing lines connect citizens in the same project
- **Building upgrades** — Buildings get turrets and flags as projects age
- **Tavern** — Idle/sleeping processes wander to "The Idle Flagon" and get a beer mug
- **Town Crier NPC** — Walks near Town Hall announcing git commits
- **Seasonal particles** — Snow, falling leaves, or floating flower petals

### Utility
- **Auto-detection** — Scans all running processes, groups terminals by project, detects Claude Code instances
- **Live web terminal** — Full PTY shell embedded in the browser
- **Terminal focus** — Jump to the exact terminal tab of any process (macOS)
- **Git activity ticker** — Scrolling bar of recent commits across all projects
- **Desktop notifications** — macOS notifications when a server crashes
- **Stats dashboard** — Population, CPU, and memory sparkline charts over time
- **Mobile spectate** — QR code opens a live read-only view on your phone (same WiFi)
- **Screenshot export** — Save your town as a PNG

## Mobile Spectate

Press `Q` to see a QR code. Scan it with your phone (must be on the same WiFi network) to get a live dashboard of your town — citizen list, CPU/memory stats, project grouping, all updating in real-time.

## Requirements

- Python 3.11+
- `psutil` and `aiohttp` (the only dependencies)
- A browser
- macOS for the `[ Go To ]` terminal focus feature (everything else works cross-platform)

## How It Works

1. **Backend** (`town.py`) scans your system with `psutil` every 3 seconds
2. Processes are categorized (AI/server/terminal/worker/docker) and grouped by project
3. Data streams to the browser via WebSocket
4. **Frontend** (`game.js`) renders a canvas-based pixel-art world
5. Buildings are dynamically placed for each detected project
6. Citizens walk around their project's building with stats from real process data

## License

MIT
