#!/usr/bin/env python3
"""
Terminal Town - A pixel-art RPG interface for your terminal sessions.

Each running terminal, Claude instance, dev server, and Docker container
becomes a citizen in your own little town. Watch them walk around, check
their stats, and manage your chaos — RPG style.

Usage:
    python town.py [--port 8742]
    Then open http://localhost:8742 in your browser.
"""

import asyncio
import fcntl
import json
import os
import pty
import re
import signal
import socket
import struct
import subprocess
import sys
import termios
import time
import webbrowser
from datetime import datetime
from pathlib import Path

try:
    import psutil
except ImportError:
    print("Installing dependencies...")
    subprocess.check_call([sys.executable, "-m", "pip", "install", "psutil", "aiohttp", "-q"])
    import psutil

from aiohttp import web

STATIC_DIR = Path(__file__).parent / "static"
PORT = int(sys.argv[sys.argv.index("--port") + 1]) if "--port" in sys.argv else 8742
HOME = os.path.expanduser("~")

# Module-level set of known CWDs for git scanning
_known_cwds: set[str] = set()

# Module-level set of previous server IDs for crash alerts
_prev_server_ids: set[str] = set()

# ── Process scanning ────────────────────────────────────────────────────────

KNOWN_SHELLS = {"zsh", "bash", "fish", "sh", "tcsh", "csh", "dash"}
SERVER_KEYWORDS = [
    "uvicorn", "gunicorn", "next dev", "next start", "npm run dev",
    "pnpm dev", "vite", "webpack", "remix dev", "nuxt dev",
    "flask run", "django", "rails s", "cargo run", "go run",
    "php artisan serve", "hugo server",
]
WORKER_KEYWORDS = ["dev", "run", "start", "serve", "watch", "build", "test", "lint"]
DOCKER_NAMES = {"docker", "dockerd", "containerd", "docker-compose"}


# ── Project detection ───────────────────────────────────────────────────────

def _try_get_cwd(proc) -> str:
    """Try to get the working directory of a process."""
    try:
        return proc.cwd()
    except (psutil.AccessDenied, psutil.NoSuchProcess, OSError):
        return ""


def _path_to_project(path: str) -> str | None:
    """Extract project directory name from a full path."""
    try:
        if not path or path == "/" or path == HOME:
            return None
        rel = os.path.relpath(path, HOME)
        parts = [p for p in rel.split("/") if p]
        if not parts or parts[0].startswith(".."):
            return None
        # Skip Desktop/ or Documents/ prefix
        if parts[0] in ("Desktop", "Documents", "Projects", "dev", "code", "src") and len(parts) > 1:
            return parts[1]
        if parts[0].startswith("."):
            return None
        return parts[0]
    except Exception:
        return None


def detect_project(proc, cmdline: str) -> str:
    """Detect which project a process belongs to based on CWD and cmdline."""
    # Try CWD first (most reliable)
    cwd = _try_get_cwd(proc) if proc else ""
    if cwd:
        proj = _path_to_project(cwd)
        if proj:
            return proj

    # Try extracting from paths in cmdline
    for part in cmdline.split():
        if HOME in part:
            proj = _path_to_project(part)
            if proj:
                return proj

    return "System"


def prettify_project_name(dirname: str) -> str:
    """Convert a directory name into a nice display name."""
    if not dirname or dirname == "System":
        return "System"
    # Replace separators with spaces
    name = dirname.replace("-", " ").replace("_", " ")
    # Remove common suffixes that add noise
    for suffix in ["archive", "project", "app", "repo"]:
        name = re.sub(rf"\s+{suffix}\s*$", "", name, flags=re.IGNORECASE)
    # Title case
    name = name.strip().title()
    # Keep recognized acronyms uppercase
    for acro in ["BB", "RE", "AI", "API", "SOS", "UI", "DB"]:
        name = re.sub(rf"\b{acro.title()}\b", acro, name)
    # Truncate for display
    if len(name) > 22:
        name = name[:20] + ".."
    return name or dirname


# ── Process categorization ──────────────────────────────────────────────────

def categorize_process(name: str, cmdline: str) -> str | None:
    low_cmd = cmdline.lower()
    low_name = name.lower()

    # Skip our own process tree
    if "town.py" in low_cmd:
        return None

    # Claude / AI instances — binary name is often the version (e.g. "2.1.84")
    is_claude = False
    if low_cmd.startswith("claude") or low_name == "claude":
        is_claude = True
    elif low_name == "node" and "claude" in low_cmd:
        is_claude = True
    elif re.match(r"^\d+\.\d+\.\d+$", name) and low_cmd.startswith("claude"):
        is_claude = True

    if is_claude:
        if "shell-snapshot" in low_cmd:
            return None
        return "ai"

    # Dev servers
    for kw in SERVER_KEYWORDS:
        if kw in low_cmd:
            return "server"

    # Docker
    if low_name in DOCKER_NAMES:
        return "docker"

    # next-server workers (spawned by Next.js)
    if "next-server" in low_cmd:
        return "worker"

    # Worker processes
    if low_name in ("node", "python", "python3", "ruby", "cargo", "go", "java", "deno", "bun"):
        for kw in WORKER_KEYWORDS:
            if kw in low_cmd:
                return "worker"

    # Terminal shells
    if low_name in KNOWN_SHELLS:
        return "terminal"

    return None


# ── Citizen naming ──────────────────────────────────────────────────────────

def get_citizen_name(ctype: str, name: str, cmdline: str) -> str:
    """Descriptive name based on what the process actually IS."""
    low = cmdline.lower()
    if ctype == "ai":
        return "Claude"
    if ctype == "server":
        if "uvicorn" in low or "gunicorn" in low:
            return "Uvicorn"
        if "next" in low:
            return "Next.js"
        if "vite" in low:
            return "Vite"
        if "pnpm" in low:
            return "pnpm"
        if "npm" in low:
            return "npm"
        if "flask" in low:
            return "Flask"
        if "django" in low:
            return "Django"
        return "Server"
    if ctype == "docker":
        return "Docker"
    if ctype == "container":
        return "Container"
    if ctype == "worker":
        if "next-server" in low:
            return "Next.js SSR"
        if "postcss" in low:
            return "PostCSS"
        if "webpack" in low:
            return "Webpack"
        if "esbuild" in low:
            return "esbuild"
        if "tsc" in low or "typescript" in low:
            return "TypeScript"
        # Try to find script name
        for part in cmdline.split():
            if part.endswith((".py", ".js", ".ts", ".sh")):
                return os.path.basename(part)
        return "Worker"
    if ctype == "terminal":
        return "Terminal"
    return name


def get_citizen_subtitle(name: str, cmdline: str, ctype: str, project: str) -> str:
    """Context subtitle: what specifically is this doing in this project."""
    low = cmdline.lower()
    proj_display = prettify_project_name(project)

    if ctype == "ai":
        parts = cmdline.split()
        if "--resume" in cmdline:
            try:
                idx = parts.index("--resume")
                if idx + 1 < len(parts) and parts[idx + 1]:
                    return f"Session {parts[idx+1][:8]}"
            except (ValueError, IndexError):
                pass
        return proj_display
    if ctype == "server":
        port = ""
        for p in cmdline.split():
            if p.isdigit() and 1000 <= int(p) <= 65535:
                port = f":{p}"
                break
            if p.startswith("--port"):
                continue
            if p.startswith(":") and p[1:].isdigit():
                port = p
                break
        if "uvicorn" in low:
            return f"API Server{port}"
        if "next" in low:
            return f"Frontend{port}"
        return f"Dev Server{port}"
    if ctype == "docker":
        return "Engine"
    if ctype == "terminal":
        return proj_display
    if ctype == "worker":
        if "next-server" in low:
            # Extract version
            import re as _re
            m = _re.search(r"v([\d.]+)", cmdline)
            ver = f" v{m.group(1)}" if m else ""
            return f"Renderer{ver}"
        return proj_display
    return ""


# ── Main scanner ────────────────────────────────────────────────────────────

def scan_processes() -> list[dict]:
    citizens = []
    terminal_by_project: dict[str, list[tuple[dict, str]]] = {}  # project -> [(info, cwd)]

    for proc in psutil.process_iter(
        ["pid", "name", "cmdline", "cpu_percent", "memory_percent", "create_time", "status"]
    ):
        try:
            info = proc.info
            name = info["name"] or ""
            cmdline_parts = info["cmdline"] or []
            cmdline = " ".join(cmdline_parts)

            ctype = categorize_process(name, cmdline)
            if not ctype:
                continue

            cwd = _try_get_cwd(proc) or ""
            if cwd:
                _known_cwds.add(cwd)
            project = detect_project(proc, cmdline)

            # Group terminals by project
            if ctype == "terminal":
                terminal_by_project.setdefault(project, []).append((info, cwd))
                continue

            try:
                ppid = proc.ppid()
            except (psutil.AccessDenied, psutil.NoSuchProcess):
                ppid = 0

            uptime_secs = time.time() - (info["create_time"] or time.time())
            level = min(99, int(uptime_secs / 600) + 1)

            cpu = round(info["cpu_percent"] or 0, 1)
            mem = round(info["memory_percent"] or 0, 1)

            citizens.append(
                {
                    "id": f"{ctype}_{info['pid']}",
                    "pid": info["pid"],
                    "ppid": ppid,
                    "name": get_citizen_name(ctype, name, cmdline),
                    "subtitle": get_citizen_subtitle(name, cmdline, ctype, project),
                    "type": ctype,
                    "project": project,
                    "projectDisplay": prettify_project_name(project),
                    "cwd": cwd or HOME,
                    "cmd": cmdline[:120],
                    "cpu": cpu,
                    "memory": mem,
                    "level": level,
                    "uptime": int(uptime_secs),
                    "status": info["status"] or "unknown",
                    "hp": max(5, 100 - int(mem * 3)),
                    "mp": max(5, 100 - int(cpu)),
                }
            )
        except (psutil.NoSuchProcess, psutil.AccessDenied, psutil.ZombieProcess):
            continue

    # ── Smart terminal grouping ──
    for project, entries in terminal_by_project.items():
        infos = [e[0] for e in entries]
        cwds = [e[1] for e in entries]
        rep = infos[0]
        rep_cwd = cwds[0] or HOME
        uptime_secs = time.time() - (rep["create_time"] or time.time())
        level = min(99, int(uptime_secs / 600) + 1)
        count = len(infos)

        try:
            rep_ppid = psutil.Process(rep["pid"]).ppid()
        except (psutil.AccessDenied, psutil.NoSuchProcess, Exception):
            rep_ppid = 0

        citizens.append(
            {
                "id": f"terminal_grp_{project}",
                "pid": rep["pid"],
                "ppid": rep_ppid,
                "name": "Terminal",
                "subtitle": f"{count} tab{'s' if count > 1 else ''}",
                "type": "terminal",
                "project": project,
                "projectDisplay": prettify_project_name(project),
                "cwd": rep_cwd,
                "cmd": f"{count} shell(s) in {project}",
                "cpu": round(sum(i["cpu_percent"] or 0 for i in infos), 1),
                "memory": round(sum(i["memory_percent"] or 0 for i in infos), 1),
                "level": level,
                "uptime": int(uptime_secs),
                "status": "active",
                "hp": max(5, 100 - int(sum(i["memory_percent"] or 0 for i in infos))),
                "mp": max(5, 100 - int(sum(i["cpu_percent"] or 0 for i in infos))),
            }
        )

    return citizens


def scan_docker_containers() -> list[dict]:
    """Scan running Docker containers as additional citizens."""
    try:
        result = subprocess.run(
            ["docker", "ps", "--format", "{{.ID}}|{{.Names}}|{{.Image}}|{{.Status}}"],
            capture_output=True,
            text=True,
            timeout=3,
        )
        if result.returncode != 0:
            return []

        containers = []
        for line in result.stdout.strip().split("\n"):
            if not line:
                continue
            parts = line.split("|")
            if len(parts) < 4:
                continue
            cid, cname, image, status = parts[0], parts[1], parts[2], parts[3]

            # Try to detect project from container name (e.g. "super-betting-db-1")
            project = "System"
            for known in ["super-betting", "hermes", "milionare", "mirofish"]:
                if known in cname.lower():
                    proj = _path_to_project(os.path.join(HOME, "Desktop", cname.rsplit("-", 2)[0]))
                    if proj:
                        project = proj
                    break

            # Friendly name from image
            img_short = image.split(":")[0].split("/")[-1]
            friendly = img_short.title()
            if "postgres" in img_short:
                friendly = "PostgreSQL"
            elif "redis" in img_short:
                friendly = "Redis"
            elif "mongo" in img_short:
                friendly = "MongoDB"
            elif "mysql" in img_short:
                friendly = "MySQL"
            elif "nginx" in img_short:
                friendly = "Nginx"

            containers.append(
                {
                    "id": f"container_{cid}",
                    "pid": 0,
                    "ppid": 0,
                    "name": friendly,
                    "subtitle": cname,
                    "type": "container",
                    "project": project,
                    "projectDisplay": prettify_project_name(project),
                    "cmd": f"docker: {cname} [{image}]",
                    "cpu": 0,
                    "memory": 0,
                    "level": 1,
                    "uptime": 0,
                    "status": status,
                    "hp": 80,
                    "mp": 80,
                }
            )
        return containers
    except Exception:
        return []


# ── Git activity scanning ──────────────────────────────────────────────────

def scan_git_activity() -> list[dict]:
    """Scan known CWDs for recent git activity."""
    commits: list[dict] = []
    seen_dirs: set[str] = set()

    for cwd in list(_known_cwds):
        # Walk up to find git root
        d = cwd
        while d and d != "/":
            if d in seen_dirs:
                break
            if os.path.isdir(os.path.join(d, ".git")):
                seen_dirs.add(d)
                try:
                    result = subprocess.run(
                        ["git", "-C", d, "log", "--oneline", "-5",
                         "--format=%h|%s|%cr|%an"],
                        capture_output=True, text=True, timeout=3,
                    )
                    if result.returncode == 0:
                        project_name = os.path.basename(d)
                        for line in result.stdout.strip().split("\n"):
                            if not line:
                                continue
                            parts = line.split("|", 3)
                            if len(parts) == 4:
                                commits.append({
                                    "hash": parts[0],
                                    "message": parts[1],
                                    "time": parts[2],
                                    "author": parts[3],
                                    "project": project_name,
                                })
                except Exception:
                    pass
                break
            d = os.path.dirname(d)

    # Sort by recency (the order from git log is already newest-first per repo,
    # but we interleave repos, so just return first 15)
    return commits[:15]


# ── Quest detection ────────────────────────────────────────────────────────

def detect_quests(citizens: list[dict]) -> list[dict]:
    """Detect active quests/alerts based on citizen state."""
    quests: list[dict] = []

    # Check for no servers running
    has_server = any(c["type"] == "server" for c in citizens)
    if not has_server:
        quests.append({
            "id": "no_servers",
            "title": "Ghost Port",
            "desc": "No dev servers running!",
            "type": "alert",
        })

    # Check for memory hogs
    for c in citizens:
        if c["memory"] > 50:
            quests.append({
                "id": "memory_hog",
                "title": "Memory Hog",
                "desc": f"{c['name']} is using >50% memory!",
                "type": "warning",
            })

    # Check for crowded town
    if len(citizens) > 15:
        quests.append({
            "id": "crowded",
            "title": "Population Boom",
            "desc": f"Town is thriving with {len(citizens)} citizens!",
            "type": "info",
        })

    # ── Story quests with progress tracking ──

    # Docker Uprising: count containers, target 3
    container_count = sum(1 for c in citizens if c["type"] == "container")
    quests.append({
        "id": "docker_uprising",
        "title": "Docker Uprising",
        "desc": f"Run 3 Docker containers ({container_count}/3)",
        "type": "story",
        "progress": min(container_count, 3),
        "target": 3,
        "complete": container_count >= 3,
    })

    # Full Stack Hero: has server + terminal + (postgres or redis in cmd), target 3
    has_terminal = any(c["type"] == "terminal" for c in citizens)
    has_db = any(
        "postgres" in c.get("cmd", "").lower() or "redis" in c.get("cmd", "").lower()
        for c in citizens
    )
    fs_progress = sum([has_server, has_terminal, has_db])
    quests.append({
        "id": "full_stack_hero",
        "title": "Full Stack Hero",
        "desc": f"Run a server, terminal, and database ({fs_progress}/3)",
        "type": "story",
        "progress": fs_progress,
        "target": 3,
        "complete": fs_progress >= 3,
    })

    # AI Council: count AI citizens, target 3
    ai_count = sum(1 for c in citizens if c["type"] == "ai")
    quests.append({
        "id": "ai_council",
        "title": "AI Council",
        "desc": f"Summon 3 AI citizens ({ai_count}/3)",
        "type": "story",
        "progress": min(ai_count, 3),
        "target": 3,
        "complete": ai_count >= 3,
    })

    # Overnight Watch: any citizen with uptime > 43200 (12h), target 1
    overnight_count = sum(1 for c in citizens if c.get("uptime", 0) > 43200)
    quests.append({
        "id": "overnight_watch",
        "title": "Overnight Watch",
        "desc": f"Have a citizen running for 12+ hours ({min(overnight_count, 1)}/1)",
        "type": "story",
        "progress": min(overnight_count, 1),
        "target": 1,
        "complete": overnight_count >= 1,
    })

    # Build Marathon: count workers, target 5
    worker_count = sum(1 for c in citizens if c["type"] == "worker")
    quests.append({
        "id": "build_marathon",
        "title": "Build Marathon",
        "desc": f"Have 5 worker processes running ({worker_count}/5)",
        "type": "story",
        "progress": min(worker_count, 5),
        "target": 5,
        "complete": worker_count >= 5,
    })

    return quests


# ── Build response ──────────────────────────────────────────────────────────

def build_response(all_citizens: list[dict], include_git: bool = False) -> dict:
    summary = {
        "total": len(all_citizens),
        "by_type": {},
        "total_cpu": round(sum(c["cpu"] for c in all_citizens), 1),
        "total_memory": round(sum(c["memory"] for c in all_citizens), 1),
    }
    for c in all_citizens:
        t = c["type"]
        summary["by_type"][t] = summary["by_type"].get(t, 0) + 1

    # Project info for dynamic building generation
    projects: dict[str, dict] = {}
    for c in all_citizens:
        proj = c.get("project", "System")
        if proj not in projects:
            projects[proj] = {"count": 0, "types": {}, "displayName": prettify_project_name(proj)}
        projects[proj]["count"] += 1
        t = c["type"]
        projects[proj]["types"][t] = projects[proj]["types"].get(t, 0) + 1

    # Total uptime per project
    for proj_key in projects:
        projects[proj_key]["totalUptime"] = sum(
            c.get("uptime", 0) for c in all_citizens if c.get("project") == proj_key
        )

    # Dominant type per project (for building visual style)
    for proj_data in projects.values():
        types = proj_data["types"]
        proj_data["dominantType"] = max(types, key=types.get) if types else "terminal"

    # System load data
    system_info = {
        "cpu_percent": psutil.cpu_percent(interval=0),
        "load_avg": list(os.getloadavg()),
        "cpu_count": psutil.cpu_count(),
        "memory_percent": psutil.virtual_memory().percent,
    }

    # Quests
    quests = detect_quests(all_citizens)

    response = {
        "citizens": all_citizens,
        "summary": summary,
        "projects": projects,
        "system": system_info,
        "quests": quests,
    }

    # Git activity (only when requested, to throttle)
    if include_git:
        response["git_activity"] = scan_git_activity()

    return response


# ── Web server ──────────────────────────────────────────────────────────────

routes = web.RouteTableDef()


@routes.get("/")
async def index(request: web.Request) -> web.FileResponse:
    return web.FileResponse(STATIC_DIR / "index.html")


@routes.get("/api/citizens")
async def get_citizens(request: web.Request) -> web.Response:
    citizens = scan_processes()
    containers = scan_docker_containers()
    include_git = request.query.get("include_git", "").lower() in ("1", "true", "yes")
    return web.json_response(build_response(citizens + containers, include_git=include_git))


@routes.get("/ws")
async def websocket_handler(request: web.Request) -> web.WebSocketResponse:
    ws = web.WebSocketResponse()
    await ws.prepare(request)

    global _prev_server_ids
    tick = 0
    try:
        while not ws.closed:
            citizens = scan_processes()
            containers = scan_docker_containers()
            all_citizens = citizens + containers
            include_git = (tick % 10 == 0)  # every 10th tick (~30s)
            response = build_response(all_citizens, include_git=include_git)

            # Crash alerts: detect servers that disappeared since last tick
            current_server_ids = {
                c["id"] for c in all_citizens if c["type"] == "server"
            }
            if _prev_server_ids:
                crashed = _prev_server_ids - current_server_ids
                if crashed:
                    response.setdefault("alerts", []).append({
                        "type": "server_crash",
                        "ids": list(crashed),
                    })
            _prev_server_ids = current_server_ids

            await ws.send_json(response)
            tick += 1
            await asyncio.sleep(3)
    except Exception:
        pass

    return ws


# ── Focus existing terminal tab (AppleScript) ───────────────────────────────

def _get_tty(pid: int) -> str | None:
    """Get the TTY device for a process, trying the process then its parent."""
    for target_pid in [pid]:
        try:
            r = subprocess.run(
                ["ps", "-o", "tty=", "-p", str(target_pid)],
                capture_output=True, text=True, timeout=2,
            )
            tty = r.stdout.strip()
            if tty and tty != "??" and tty != "?":
                return tty
        except Exception:
            pass
        # Try parent
        try:
            proc = psutil.Process(target_pid)
            ppid = proc.ppid()
            r = subprocess.run(
                ["ps", "-o", "tty=", "-p", str(ppid)],
                capture_output=True, text=True, timeout=2,
            )
            tty = r.stdout.strip()
            if tty and tty != "??" and tty != "?":
                return tty
        except Exception:
            pass
    return None


@routes.post("/api/focus")
async def focus_terminal(request: web.Request) -> web.Response:
    """Focus the terminal tab where a given process is running."""
    data = await request.json()
    pid = data.get("pid")
    if not pid:
        return web.json_response({"ok": False, "error": "No PID"})

    tty_short = _get_tty(pid)
    if not tty_short:
        return web.json_response({"ok": False, "error": "Process has no TTY"})

    tty_full = f"/dev/{tty_short}"

    # Try iTerm2
    iterm_script = f'''
tell application "System Events"
    set isRunning to exists (processes where name is "iTerm2")
end tell
if isRunning then
    tell application "iTerm2"
        repeat with w in windows
            tell w
                repeat with t in tabs
                    tell t
                        repeat with s in sessions
                            if (tty of s) contains "{tty_short}" then
                                select s
                                tell application "iTerm2" to activate
                                return "found"
                            end if
                        end repeat
                    end tell
                end repeat
            end tell
        end repeat
    end tell
end if
return "not_found"
'''
    try:
        r = subprocess.run(
            ["osascript", "-e", iterm_script],
            capture_output=True, text=True, timeout=5,
        )
        if r.stdout.strip() == "found":
            return web.json_response({"ok": True, "app": "iTerm2", "tty": tty_full})
    except Exception:
        pass

    # Try Terminal.app
    term_script = f'''
tell application "System Events"
    set isRunning to exists (processes where name is "Terminal")
end tell
if isRunning then
    tell application "Terminal"
        repeat with w in windows
            tell w
                repeat with i from 1 to (count tabs)
                    if (tty of tab i) contains "{tty_short}" then
                        set selected tab to tab i
                        set frontmost to true
                    end if
                end repeat
            end tell
        end repeat
        activate
        return "found"
    end tell
end if
return "not_found"
'''
    try:
        r = subprocess.run(
            ["osascript", "-e", term_script],
            capture_output=True, text=True, timeout=5,
        )
        if r.stdout.strip() == "found":
            return web.json_response({"ok": True, "app": "Terminal", "tty": tty_full})
    except Exception:
        pass

    return web.json_response({"ok": False, "error": f"Tab not found for {tty_full}"})


@routes.post("/api/kill")
async def kill_process(request: web.Request) -> web.Response:
    """Terminate a process by PID."""
    data = await request.json()
    pid = data.get("pid")
    if not pid:
        return web.json_response({"ok": False, "error": "No PID provided"})
    try:
        proc = psutil.Process(pid)
        proc_name = proc.name()
        try:
            proc_cmd = " ".join(proc.cmdline())[:120]
        except (psutil.AccessDenied, psutil.NoSuchProcess):
            proc_cmd = ""
        proc.terminate()
        return web.json_response({"ok": True, "name": proc_name, "cmd": proc_cmd})
    except psutil.NoSuchProcess:
        return web.json_response({"ok": False, "error": f"Process {pid} not found"})
    except psutil.AccessDenied:
        return web.json_response({"ok": False, "error": f"Access denied for PID {pid}"})
    except Exception as e:
        return web.json_response({"ok": False, "error": str(e)})


@routes.get("/api/newspaper")
async def newspaper(request: web.Request) -> web.Response:
    """Generate newspaper headlines from current town state."""
    citizens = scan_processes()
    containers = scan_docker_containers()
    all_citizens = citizens + containers

    headlines = []

    # Population headline
    headlines.append(f"Town population reaches {len(all_citizens)} citizens!")

    # Busiest project
    project_counts: dict[str, int] = {}
    for c in all_citizens:
        proj = c.get("project", "System")
        project_counts[proj] = project_counts.get(proj, 0) + 1
    if project_counts:
        busiest = max(project_counts, key=project_counts.get)
        headlines.append(
            f"{prettify_project_name(busiest)} district is the busiest with {project_counts[busiest]} residents"
        )

    # CPU usage summary
    total_cpu = sum(c["cpu"] for c in all_citizens)
    if total_cpu > 50:
        headlines.append(f"ALERT: Total CPU usage hits {round(total_cpu, 1)}% -- town resources strained!")
    else:
        headlines.append(f"Town CPU usage at a calm {round(total_cpu, 1)}%")

    # Latest git commit
    git_activity = scan_git_activity()
    if git_activity:
        latest = git_activity[0]
        headlines.append(
            f"Breaking: New commit in {latest['project']} -- \"{latest['message']}\" ({latest['time']})"
        )

    # Oldest citizen
    if all_citizens:
        oldest = max(all_citizens, key=lambda c: c.get("uptime", 0))
        hours = oldest.get("uptime", 0) / 3600
        headlines.append(f"Elder {oldest['name']} has been running for {hours:.1f} hours")

    # Type distribution
    type_counts: dict[str, int] = {}
    for c in all_citizens:
        t = c["type"]
        type_counts[t] = type_counts.get(t, 0) + 1
    type_summary = ", ".join(f"{count} {t}(s)" for t, count in sorted(type_counts.items(), key=lambda x: -x[1]))
    headlines.append(f"Census report: {type_summary}")

    today = datetime.now().strftime("%B %d, %Y")
    return web.json_response({"headlines": headlines, "date": today})


@routes.get("/api/stats")
async def stats(request: web.Request) -> web.Response:
    """Return aggregated stats: citizen count, CPU, memory, breakdown by type."""
    citizens = scan_processes()
    containers = scan_docker_containers()
    all_citizens = citizens + containers

    by_type: dict[str, dict] = {}
    for c in all_citizens:
        t = c["type"]
        if t not in by_type:
            by_type[t] = {"count": 0, "cpu": 0.0, "mem": 0.0}
        by_type[t]["count"] += 1
        by_type[t]["cpu"] += c["cpu"]
        by_type[t]["mem"] += c["memory"]

    # Round the accumulated floats
    for entry in by_type.values():
        entry["cpu"] = round(entry["cpu"], 1)
        entry["mem"] = round(entry["mem"], 1)

    return web.json_response({
        "current": {
            "citizen_count": len(all_citizens),
            "cpu": round(sum(c["cpu"] for c in all_citizens), 1),
            "memory": round(sum(c["memory"] for c in all_citizens), 1),
            "by_type": by_type,
        }
    })


@routes.get("/api/tree")
async def tree(request: web.Request) -> web.Response:
    """Return all citizens with their ppid field for process tree visualization."""
    citizens = scan_processes()
    containers = scan_docker_containers()
    return web.json_response(citizens + containers)


@routes.get("/api/qr")
async def qr_info(request: web.Request) -> web.Response:
    """Return the local spectate URL for QR code generation."""
    try:
        s = socket.socket(socket.AF_INET, socket.SOCK_DGRAM)
        s.connect(("8.8.8.8", 80))
        local_ip = s.getsockname()[0]
        s.close()
    except Exception:
        local_ip = "127.0.0.1"
    return web.json_response({"url": f"http://{local_ip}:{PORT}/spectate"})


@routes.get("/spectate")
async def spectate(request: web.Request) -> web.FileResponse:
    """Serve the spectate view."""
    return web.FileResponse(STATIC_DIR / "spectate.html")


# ── Interactive PTY terminal ─────────────────────────────────────────────────

@routes.get("/ws/terminal")
async def terminal_ws(request: web.Request) -> web.WebSocketResponse:
    """Open a live shell session via WebSocket, connected to a real PTY."""
    ws = web.WebSocketResponse()
    await ws.prepare(request)

    cwd = request.query.get("cwd", HOME)
    if not os.path.isdir(cwd):
        cwd = HOME

    shell = os.environ.get("SHELL", "/bin/zsh")

    # Create pseudo-terminal pair
    master_fd, slave_fd = pty.openpty()

    # Initial terminal size
    winsize = struct.pack("HHHH", 30, 120, 0, 0)
    fcntl.ioctl(slave_fd, termios.TIOCSWINSZ, winsize)

    pid = os.fork()
    if pid == 0:
        # ── Child: become the shell ──
        os.close(master_fd)
        os.setsid()
        fcntl.ioctl(slave_fd, termios.TIOCSCTTY, 0)
        os.dup2(slave_fd, 0)
        os.dup2(slave_fd, 1)
        os.dup2(slave_fd, 2)
        if slave_fd > 2:
            os.close(slave_fd)
        os.chdir(cwd)
        os.execvp(shell, [shell])
        os._exit(1)

    # ── Parent: bridge master_fd <-> WebSocket ──
    os.close(slave_fd)

    # Non-blocking reads
    flags = fcntl.fcntl(master_fd, fcntl.F_GETFL)
    fcntl.fcntl(master_fd, fcntl.F_SETFL, flags | os.O_NONBLOCK)

    loop = asyncio.get_event_loop()
    output_queue: asyncio.Queue[bytes] = asyncio.Queue()

    def _on_pty_readable():
        try:
            data = os.read(master_fd, 65536)
            if data:
                output_queue.put_nowait(data)
        except (OSError, BlockingIOError):
            pass

    loop.add_reader(master_fd, _on_pty_readable)

    async def _send_output():
        while not ws.closed:
            try:
                data = await asyncio.wait_for(output_queue.get(), timeout=0.1)
                await ws.send_bytes(data)
            except asyncio.TimeoutError:
                continue
            except Exception:
                break

    send_task = asyncio.create_task(_send_output())

    try:
        async for msg in ws:
            if msg.type == web.WSMsgType.TEXT:
                text = msg.data
                # Resize command: \x01resize:rows,cols
                if text.startswith("\x01resize:"):
                    try:
                        parts = text[8:].split(",")
                        rows, cols = int(parts[0]), int(parts[1])
                        winsize = struct.pack("HHHH", rows, cols, 0, 0)
                        fcntl.ioctl(master_fd, termios.TIOCSWINSZ, winsize)
                        os.kill(pid, signal.SIGWINCH)
                    except Exception:
                        pass
                    continue
                os.write(master_fd, text.encode())
            elif msg.type == web.WSMsgType.BINARY:
                os.write(master_fd, msg.data)
    except Exception:
        pass
    finally:
        send_task.cancel()
        loop.remove_reader(master_fd)
        try:
            os.close(master_fd)
        except OSError:
            pass
        try:
            os.kill(pid, signal.SIGTERM)
            os.waitpid(pid, 0)
        except OSError:
            pass

    return ws


# Serve static files
routes.static("/static", STATIC_DIR)


def main():
    app = web.Application()
    app.add_routes(routes)

    print(f"""
╔══════════════════════════════════════════════════╗
║                                                  ║
║   🏘️  T E R M I N A L   T O W N  🏘️              ║
║                                                  ║
║   Your processes are citizens in a pixel town!   ║
║                                                  ║
║   → http://localhost:{PORT}                       ║
║                                                  ║
╚══════════════════════════════════════════════════╝
""")

    webbrowser.open(f"http://localhost:{PORT}")
    web.run_app(app, host="0.0.0.0", port=PORT, print=None)


if __name__ == "__main__":
    main()
