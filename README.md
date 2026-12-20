# LogSherlock

**AI Incident Debugger for Docker & CI/CD** — compress noisy container and GitHub Actions logs in pure Python, then pinpoint the root cause, evidence lines, and an exact copy-pasteable patch command using **Groq (`llama-3.3-70b-versatile`)**.

## The Problem

Production Docker containers and CI/CD pipelines routinely emit hundreds or thousands of lines of ANSI-colored startup chatter, repeated health probes, and cache messages around a single fatal crash. Pasting raw logs into an LLM wastes tokens, hits context limits, and dilutes accuracy.

LogSherlock solves this by stripping ANSI noise, collapsing repeated lines into `[xN]` counts, and isolating only error signatures plus 3 lines of surrounding context *before* calling the LLM.

## Architecture

```text
+----------+     +-----------------------+     +---------------------+     +------------------+
| Raw Logs | --> | Python Log Compressor | --> | Groq LLaMA 3.3 70B  | --> | Structured Patch |
+----------+     +-----------------------+     +---------------------+     +------------------+
                   - Strip ANSI codes            - JSON object mode          - Root cause
                   - Error keyword window        - Severity & confidence     - Evidence snippet
                     (+/- 3 context lines)       - Verbatim evidence         - Fix explanation
                   - Dedup repeats [xN]                                      - Copyable command
```

## Project Structure

```text
logsherlock/
├── backend/
│   ├── .env.example        # Template for GROQ_API_KEY
│   ├── compressor.py       # Pure Python log compression engine
│   ├── main.py             # FastAPI server (/api/health, /api/analyze)
│   └── requirements.txt    # Python dependencies
├── frontend/
│   ├── index.html
│   ├── package.json
│   ├── postcss.config.js
│   ├── tailwind.config.js
│   ├── vite.config.js
│   └── src/
│       ├── App.jsx         # Dark-mode split-pane DevOps UI
│       ├── index.css
│       ├── main.jsx
│       └── sampleLogs.js   # 3 realistic 40+ line crash presets
├── .gitignore
├── Dockerfile              # Container image for the FastAPI backend
└── README.md
```

## Quick Start (2 Terminals)

### Terminal 1 — FastAPI Backend

```bash
cd backend
python -m venv venv

# Windows (PowerShell)
venv\Scripts\Activate.ps1
# macOS / Linux
# source venv/bin/activate

pip install -r requirements.txt
cp .env.example .env
# Edit backend/.env and paste your real GROQ_API_KEY

uvicorn main:app --reload --port 8000
```

Verify the API is running: `http://localhost:8000/api/health`

### Terminal 2 — React + Vite Frontend

```bash
cd frontend
npm install
npm run dev
```

Open `http://localhost:5173` in your browser, pick one of the sample crash presets (or paste your own logs), and click **Diagnose Incident**.

## Running the Backend with Docker

```bash
docker build -t logsherlock-backend .
docker run --rm -p 8000:8000 --env-file backend/.env logsherlock-backend
```

## API Endpoints

| Method | Endpoint | Description |
| :--- | :--- | :--- |
| `GET` | `/api/health` | Returns service status, active model, and whether `GROQ_API_KEY` is configured. |
| `POST` | `/api/analyze` | Compresses logs (`{ "logs": "...", "source_type": "docker" \| "github_actions" }`) and returns structured diagnosis + `compression_stats`. |
