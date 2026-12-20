"""FastAPI backend for LogSherlock — AI Incident Debugger for Docker & DevOps."""

from __future__ import annotations

import json
import os
from pathlib import Path
from typing import Literal

from dotenv import load_dotenv
from fastapi import FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from groq import APIConnectionError, APIStatusError, AuthenticationError, Groq, RateLimitError
from pydantic import BaseModel, Field, field_validator

from compressor import compress_logs

BASE_DIR = Path(__file__).resolve().parent
load_dotenv(BASE_DIR / ".env")
load_dotenv()

MODEL_NAME = "openai/gpt-oss-120b"
PLACEHOLDER_KEY = "your_groq_api_key_here"

SYSTEM_PROMPT = """You are LogSherlock, a principal SRE and DevOps incident debugger.
Analyze the provided compressed Docker or GitHub Actions logs and return ONLY a strict JSON object with these exact keys:
{
  "root_cause": "Clear, concise summary of the exact root cause (1-2 sentences).",
  "severity": "Critical" | "High" | "Medium",
  "confidence_score": 0-100 integer,
  "evidence_lines": ["Exact verbatim log lines proving the root cause (2-6 lines)"],
  "fix_explanation": "Actionable step-by-step explanation of why this happened and how the fix resolves it.",
  "patch_command": "Exact CLI command, environment variable fix, or Dockerfile diff to resolve the incident."
}

Rules:
- Respond with valid JSON only, no markdown fences or extra prose.
- severity must be strictly one of: "Critical", "High", "Medium".
- confidence_score must be an integer between 0 and 100.
- evidence_lines must contain verbatim lines copied directly from the input logs.
- patch_command should be immediately usable (copy-pasteable command, .env line, or unified diff).
- When source_type is "docker" (Docker container), prefer `docker run -e` / `docker-compose.yml` (or Docker CLI) fixes unless Kubernetes/Pod explicitly appears in the logs."""

app = FastAPI(
    title="LogSherlock API",
    description="AI Incident Debugger for Docker & DevOps powered by Groq LLaMA 3.3 70B.",
    version="1.0.0",
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=False,
    allow_methods=["*"],
    allow_headers=["*"],
)


class AnalyzeRequest(BaseModel):
    logs: str = Field(..., min_length=1, description="Raw Docker or GitHub Actions logs")
    source_type: Literal["docker", "github_actions"] = Field(
        default="docker",
        description="Origin platform of the logs",
    )


class CompressionStats(BaseModel):
    original_lines: int
    compressed_lines: int
    reduction_percent: float


class DiagnosisPayload(BaseModel):
    root_cause: str
    severity: Literal["Critical", "High", "Medium"]
    confidence_score: int = Field(..., ge=0, le=100)
    evidence_lines: list[str]
    fix_explanation: str
    patch_command: str

    @field_validator("severity", mode="before")
    @classmethod
    def normalize_severity(cls, value: object) -> str:
        raw = str(value or "").strip().lower()
        if raw == "critical":
            return "Critical"
        if raw == "high":
            return "High"
        return "Medium"

    @field_validator("confidence_score", mode="before")
    @classmethod
    def clamp_confidence(cls, value: object) -> int:
        try:
            score = int(round(float(value)))  # type: ignore[arg-type]
        except (TypeError, ValueError):
            score = 50
        return max(0, min(100, score))

    @field_validator("evidence_lines", mode="before")
    @classmethod
    def ensure_string_list(cls, value: object) -> list[str]:
        if isinstance(value, list):
            return [str(item) for item in value if str(item).strip()]
        if isinstance(value, str) and value.strip():
            return [value.strip()]
        return []


class AnalyzeResponse(DiagnosisPayload):
    compressed_logs: str
    compression_stats: CompressionStats


def _get_groq_api_key() -> str:
    """Retrieve and validate the configured Groq API key."""
    # Re-read .env gracefully in case the user added their key after startup
    env_path = BASE_DIR / ".env"
    if env_path.exists():
        load_dotenv(env_path, override=False)

    api_key = os.getenv("GROQ_API_KEY", "").strip()
    if not api_key or api_key == PLACEHOLDER_KEY:
        raise HTTPException(
            status_code=503,
            detail=(
                "GROQ_API_KEY is missing or still set to the placeholder value. "
                "Add your real key to backend/.env and try again."
            ),
        )
    return api_key


@app.get("/api/health")
def health_check() -> dict[str, object]:
    """Health check endpoint reporting API and Groq configuration status."""
    api_key = os.getenv("GROQ_API_KEY", "").strip()
    groq_configured = bool(api_key and api_key != PLACEHOLDER_KEY)
    return {
        "status": "ok",
        "service": "LogSherlock",
        "model": MODEL_NAME,
        "groq_configured": groq_configured,
    }


@app.post("/api/analyze", response_model=AnalyzeResponse)
def analyze_logs(payload: AnalyzeRequest) -> AnalyzeResponse:
    """Compress raw logs and diagnose the incident via Groq LLaMA 3.3 70B."""
    if not payload.logs.strip():
        raise HTTPException(status_code=400, detail="Logs payload cannot be empty.")

    compression = compress_logs(payload.logs)
    api_key = _get_groq_api_key()

    source_label = "Docker container" if payload.source_type == "docker" else "GitHub Actions CI/CD"
    user_prompt = (
        f"Source type: {source_label}\n"
        f"Compression stats: {compression['original_lines']} raw lines -> "
        f"{compression['compressed_lines']} compressed lines "
        f"({compression['reduction_percent']}% noise removed).\n\n"
        f"Compressed logs:\n```\n{compression['compressed_logs']}\n```"
    )

    try:
        client = Groq(api_key=api_key)
        completion = client.chat.completions.create(
            model=MODEL_NAME,
            temperature=0.1,
            response_format={"type": "json_object"},
            messages=[
                {"role": "system", "content": SYSTEM_PROMPT},
                {"role": "user", "content": user_prompt},
            ],
        )
    except AuthenticationError as exc:
        raise HTTPException(
            status_code=401,
            detail="Invalid GROQ_API_KEY. Please verify the key in backend/.env.",
        ) from exc
    except RateLimitError as exc:
        raise HTTPException(
            status_code=429,
            detail="Groq API rate limit reached. Wait a moment and retry.",
        ) from exc
    except APIConnectionError as exc:
        raise HTTPException(
            status_code=502,
            detail="Unable to reach the Groq API. Check your internet connection.",
        ) from exc
    except APIStatusError as exc:
        raise HTTPException(
            status_code=502,
            detail=f"Groq API returned an error ({exc.status_code}): {exc.message}",
        ) from exc
    except Exception as exc:
        raise HTTPException(
            status_code=500,
            detail=f"Unexpected error calling Groq API: {exc}",
        ) from exc

    raw_content = (completion.choices[0].message.content or "").strip()
    if not raw_content:
        raise HTTPException(
            status_code=502,
            detail="Groq returned an empty response. Please try again.",
        )

    try:
        parsed = json.loads(raw_content)
        diagnosis = DiagnosisPayload.model_validate(parsed)
    except (json.JSONDecodeError, ValueError) as exc:
        raise HTTPException(
            status_code=502,
            detail=f"Groq returned malformed JSON diagnosis: {exc}",
        ) from exc

    return AnalyzeResponse(
        root_cause=diagnosis.root_cause,
        severity=diagnosis.severity,
        confidence_score=diagnosis.confidence_score,
        evidence_lines=diagnosis.evidence_lines,
        fix_explanation=diagnosis.fix_explanation,
        patch_command=diagnosis.patch_command,
        compressed_logs=compression["compressed_logs"],
        compression_stats=CompressionStats(
            original_lines=compression["original_lines"],
            compressed_lines=compression["compressed_lines"],
            reduction_percent=compression["reduction_percent"],
        ),
    )
