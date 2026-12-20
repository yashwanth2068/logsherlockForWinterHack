"""Pure Python log compression engine for LogSherlock."""

from __future__ import annotations

import re
from typing import Any

# Matches standard CSI, OSC, and single-character ANSI escape sequences.
ANSI_ESCAPE_RE = re.compile(
    r"\x1B(?:\][^\x07\x1B]*(?:\x07|\x1B\\)|\[[0-?]*[ -/]*[@-~]|[@-Z\\-_])"
)

ERROR_KEYWORDS: tuple[str, ...] = (
    "ERROR",
    "FATAL",
    "Exception",
    "Traceback",
    "EADDRINUSE",
    "ModuleNotFoundError",
    "exit code",
    "failed",
    "PermissionError",
    "panic",
    "segfault",
    "Cannot find module",
)

ERROR_PATTERN = re.compile(
    "|".join(re.escape(keyword) for keyword in ERROR_KEYWORDS),
    re.IGNORECASE,
)

CONTEXT_LINES = 3
FALLBACK_TAIL_LINES = 60


def strip_ansi(text: str) -> str:
    """Remove ANSI escape color and control codes from text."""
    return ANSI_ESCAPE_RE.sub("", text)


def _deduplicate_consecutive(lines: list[str]) -> list[tuple[str, int]]:
    """Collapse consecutive identical lines into (line, count) tuples."""
    if not lines:
        return []

    deduped: list[tuple[str, int]] = []
    prev_line = lines[0]
    count = 1

    for line in lines[1:]:
        if line == prev_line:
            count += 1
        else:
            deduped.append((prev_line, count))
            prev_line = line
            count = 1

    deduped.append((prev_line, count))
    return deduped


def _format_entry(line: str, count: int) -> str:
    """Format a deduplicated line entry with [xN] suffix when repeated."""
    if count > 1:
        return f"{line} [x{count}]"
    return line


def compress_logs(raw_logs: str, context_lines: int = CONTEXT_LINES) -> dict[str, Any]:
    """Compress noisy DevOps/CI logs while preserving errors and surrounding context.

    Steps:
    1. Strip ANSI escape sequences.
    2. Deduplicate consecutive identical lines with [xN] counts.
    3. Keep lines matching error keywords plus `context_lines` before and after.
       If no keywords match, preserve the deduplicated tail lines so the AI still
       receives meaningful context.
    4. Return compressed output and line-reduction statistics.
    """
    cleaned = strip_ansi(raw_logs)
    raw_lines = [line.rstrip("\r") for line in cleaned.splitlines()]
    original_lines = len(raw_lines)

    if original_lines == 0:
        return {
            "compressed_logs": "",
            "original_lines": 0,
            "compressed_lines": 0,
            "reduction_percent": 0.0,
        }

    # Collapse consecutive identical lines before windowing so context lines
    # capture real preceding/following events instead of repeated noise.
    deduped = _deduplicate_consecutive(raw_lines)

    match_indices = [
        idx for idx, (line, _) in enumerate(deduped) if ERROR_PATTERN.search(line)
    ]

    output_lines: list[str] = []

    if match_indices:
        kept_indices: set[int] = set()
        max_index = len(deduped) - 1
        for idx in match_indices:
            start = max(0, idx - context_lines)
            end = min(max_index, idx + context_lines)
            kept_indices.update(range(start, end + 1))

        sorted_kept = sorted(kept_indices)
        prev_idx: int | None = None

        for idx in sorted_kept:
            if prev_idx is not None and idx - prev_idx > 1:
                omitted_raw = sum(
                    deduped[skipped][1] for skipped in range(prev_idx + 1, idx)
                )
                if omitted_raw > 1:
                    output_lines.append(f"... [{omitted_raw} lines omitted] ...")
            line, count = deduped[idx]
            output_lines.append(_format_entry(line, count))
            prev_idx = idx
    else:
        tail = deduped[-FALLBACK_TAIL_LINES:]
        for line, count in tail:
            output_lines.append(_format_entry(line, count))

    compressed_logs = "\n".join(output_lines)
    compressed_lines = len(output_lines)

    raw_reduction = ((original_lines - compressed_lines) / original_lines) * 100.0
    reduction_percent = round(max(0.0, min(100.0, raw_reduction)), 1)

    return {
        "compressed_logs": compressed_logs,
        "original_lines": original_lines,
        "compressed_lines": compressed_lines,
        "reduction_percent": reduction_percent,
    }
