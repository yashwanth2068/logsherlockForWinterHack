import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  Activity,
  AlertOctagon,
  AlertTriangle,
  Check,
  ChevronDown,
  ChevronRight,
  Container,
  Copy,
  FileText,
  Gauge,
  GitBranch,
  Info,
  Loader2,
  RefreshCw,
  SearchCode,
  ShieldAlert,
  Sparkles,
  Terminal,
  Trash2,
  Upload,
  Wifi,
  WifiOff,
  Wrench,
} from "lucide-react";
import { SAMPLE_PRESETS } from "./sampleLogs.js";

const API_BASE = import.meta.env.VITE_API_URL || "http://localhost:8000";

const SEVERITY_STYLES = {
  Critical: {
    badge: "bg-rose-500/15 text-rose-300 border-rose-500/40",
    dot: "bg-rose-400",
    icon: AlertOctagon,
  },
  High: {
    badge: "bg-amber-500/15 text-amber-300 border-amber-500/40",
    dot: "bg-amber-400",
    icon: AlertTriangle,
  },
  Medium: {
    badge: "bg-emerald-500/15 text-emerald-300 border-emerald-500/40",
    dot: "bg-emerald-400",
    icon: Info,
  },
};

export default function App() {
  const [sourceType, setSourceType] = useState("docker");
  const [logs, setLogs] = useState("");
  const [activePreset, setActivePreset] = useState(null);
  const [loading, setLoading] = useState(false);
  const [result, setResult] = useState(null);
  const [error, setError] = useState(null);
  const [copied, setCopied] = useState(false);
  const [showCompressed, setShowCompressed] = useState(false);
  const [health, setHealth] = useState({ status: "checking", groqConfigured: false });
  const fileInputRef = useRef(null);

  const lineCount = useMemo(() => {
    if (!logs.trim()) return 0;
    return logs.split(/\r?\n/).length;
  }, [logs]);

  const checkHealth = async () => {
    setHealth((prev) => ({ ...prev, status: "checking" }));
    try {
      const res = await fetch(`${API_BASE}/api/health`);
      if (!res.ok) throw new Error("Health endpoint returned error");
      const data = await res.json();
      setHealth({
        status: "online",
        groqConfigured: Boolean(data.groq_configured),
        model: data.model,
      });
    } catch {
      setHealth({ status: "offline", groqConfigured: false });
    }
  };

  useEffect(() => {
    checkHealth();
  }, []);

  const handleLoadPreset = (preset) => {
    setSourceType(preset.sourceType);
    setLogs(preset.logs);
    setActivePreset(preset.id);
    setError(null);
  };

  const handleClear = () => {
    setLogs("");
    setActivePreset(null);
    setError(null);
  };

  const handleFileUpload = (event) => {
    const file = event.target.files?.[0];
    if (!file) return;

    const reader = new FileReader();
    reader.onload = (loadEvent) => {
      const text = typeof loadEvent.target?.result === "string" ? loadEvent.target.result : "";
      setLogs(text);
      setActivePreset(null);
      setError(null);
    };
    reader.onerror = () => {
      setError(`Failed to read file "${file.name}". Please try another .log or .txt file.`);
    };
    reader.readAsText(file);
    event.target.value = "";
  };

  const handleDiagnose = async () => {
    if (!logs.trim()) {
      setError("Paste container or CI/CD logs—or pick a sample preset—before diagnosing.");
      return;
    }

    setLoading(true);
    setError(null);
    setCopied(false);
    setShowCompressed(false);

    try {
      const res = await fetch(`${API_BASE}/api/analyze`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          logs,
          source_type: sourceType,
        }),
      });

      const data = await res.json().catch(() => null);

      if (!res.ok) {
        const message =
          data?.detail || `Request failed with status ${res.status}.`;
        throw new Error(message);
      }

      setResult(data);
    } catch (err) {
      if (err instanceof TypeError) {
        setError(
          `Cannot reach the LogSherlock backend at ${API_BASE}. Make sure FastAPI is running on port 8000.`
        );
      } else {
        setError(err.message || "Unexpected error while analyzing logs.");
      }
      setHealth((prev) =>
        err instanceof TypeError ? { status: "offline", groqConfigured: false } : prev
      );
    } finally {
      setLoading(false);
    }
  };

  const handleCopyPatch = async () => {
    if (!result?.patch_command) return;
    try {
      await navigator.clipboard.writeText(result.patch_command);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      const textarea = document.createElement("textarea");
      textarea.value = result.patch_command;
      document.body.appendChild(textarea);
      textarea.select();
      document.execCommand("copy");
      document.body.removeChild(textarea);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    }
  };

  const severityMeta =
    SEVERITY_STYLES[result?.severity] || SEVERITY_STYLES.Medium;
  const SeverityIcon = severityMeta.icon;

  return (
    <div className="min-h-screen bg-slate-950 text-slate-100 flex flex-col">
      {/* Header */}
      <header className="border-b border-slate-800/80 bg-slate-950/90 backdrop-blur-md sticky top-0 z-20">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-emerald-500/20 to-cyan-500/20 border border-emerald-500/40 flex items-center justify-center shrink-0">
              <SearchCode className="w-5 h-5 text-emerald-400" />
            </div>
            <div className="min-w-0">
              <h1 className="text-lg sm:text-xl font-bold tracking-tight text-white flex items-center gap-2">
                LogSherlock
                <span className="hidden sm:inline-block text-[10px] font-semibold uppercase tracking-wider px-2 py-0.5 rounded-full bg-slate-800 text-slate-300 border border-slate-700">
                  v1.0
                </span>
              </h1>
              <p className="text-xs text-slate-400 truncate">
                AI Incident Debugger for Docker &amp; CI/CD
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={checkHealth}
            title="Click to re-check backend status"
            className={`inline-flex items-center gap-2 px-3 py-1.5 rounded-full text-xs font-medium border transition-colors shrink-0 ${
              health.status === "online" && health.groqConfigured
                ? "bg-emerald-500/10 text-emerald-300 border-emerald-500/30 hover:bg-emerald-500/20"
                : health.status === "online" && !health.groqConfigured
                ? "bg-amber-500/10 text-amber-300 border-amber-500/30 hover:bg-amber-500/20"
                : health.status === "offline"
                ? "bg-rose-500/10 text-rose-300 border-rose-500/30 hover:bg-rose-500/20"
                : "bg-slate-800 text-slate-300 border-slate-700"
            }`}
          >
            {health.status === "online" ? (
              <Wifi className="w-3.5 h-3.5" />
            ) : health.status === "offline" ? (
              <WifiOff className="w-3.5 h-3.5" />
            ) : (
              <RefreshCw className="w-3.5 h-3.5 animate-spin" />
            )}
            <span className="hidden sm:inline">
              {health.status === "online" && health.groqConfigured
                ? "Groq Ready · GPT-OSS 120B"
                : health.status === "online" && !health.groqConfigured
                ? "Backend Online · API Key Missing"
                : health.status === "offline"
                ? "Backend Offline"
                : "Checking API..."}
            </span>
            <span className="sm:hidden">
              {health.status === "online" && health.groqConfigured
                ? "Ready"
                : health.status === "online"
                ? "Key Missing"
                : health.status === "offline"
                ? "Offline"
                : "Checking"}
            </span>
          </button>
        </div>
      </header>

      {/* Main Split Workspace */}
      <main className="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 lg:px-8 py-6">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* Left Panel: Input */}
          <section className="lg:col-span-5 bg-slate-900 border border-slate-800 rounded-2xl p-5 shadow-xl shadow-black/25 flex flex-col gap-5">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Terminal className="w-4 h-4 text-emerald-400" />
                <h2 className="text-sm font-semibold text-white uppercase tracking-wider">
                  Incident Logs
                </h2>
              </div>
              <span className="text-xs text-slate-400 font-mono">
                {lineCount} {lineCount === 1 ? "line" : "lines"}
              </span>
            </div>

            {/* Source Type Toggle */}
            <div className="grid grid-cols-2 p-1 bg-slate-950 rounded-xl border border-slate-800">
              <button
                type="button"
                onClick={() => setSourceType("docker")}
                className={`flex items-center justify-center gap-2 py-2 px-3 rounded-lg text-xs font-semibold transition-all ${
                  sourceType === "docker"
                    ? "bg-slate-800 text-emerald-300 shadow-sm border border-slate-700"
                    : "text-slate-400 hover:text-slate-200 border border-transparent"
                }`}
              >
                <Container className="w-3.5 h-3.5" />
                Docker Logs
              </button>
              <button
                type="button"
                onClick={() => setSourceType("github_actions")}
                className={`flex items-center justify-center gap-2 py-2 px-3 rounded-lg text-xs font-semibold transition-all ${
                  sourceType === "github_actions"
                    ? "bg-slate-800 text-emerald-300 shadow-sm border border-slate-700"
                    : "text-slate-400 hover:text-slate-200 border border-transparent"
                }`}
              >
                <GitBranch className="w-3.5 h-3.5" />
                GitHub Actions
              </button>
            </div>

            {/* Sample Presets */}
            <div className="flex flex-col gap-2">
              <span className="text-xs font-medium text-slate-400">
                Try a realistic crash sample:
              </span>
              <div className="flex flex-wrap gap-2">
                {SAMPLE_PRESETS.map((preset) => (
                  <button
                    key={preset.id}
                    type="button"
                    onClick={() => handleLoadPreset(preset)}
                    className={`text-left text-xs px-3 py-1.5 rounded-lg border transition-all ${
                      activePreset === preset.id
                        ? "bg-emerald-500/15 border-emerald-500/50 text-emerald-200"
                        : "bg-slate-950/70 border-slate-800 text-slate-300 hover:border-slate-600 hover:text-white"
                    }`}
                  >
                    {preset.label}
                  </button>
                ))}
              </div>
            </div>

            {/* Log Textarea */}
            <div className="relative flex flex-col gap-2">
              <textarea
                value={logs}
                onChange={(e) => {
                  setLogs(e.target.value);
                  setActivePreset(null);
                }}
                placeholder="Paste raw Docker container stdout/stderr or GitHub Actions build logs here (ANSI color codes are stripped automatically)..."
                spellCheck={false}
                className="w-full h-80 sm:h-96 rounded-xl bg-slate-950 border border-slate-800 focus:border-emerald-500/60 focus:ring-2 focus:ring-emerald-500/20 outline-none p-4 font-mono text-xs leading-relaxed text-slate-200 placeholder:text-slate-600 resize-y"
              />
              <div className="flex items-center justify-end gap-3">
                <input
                  ref={fileInputRef}
                  type="file"
                  accept=".log,.txt,text/plain"
                  onChange={handleFileUpload}
                  className="hidden"
                />
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className="inline-flex items-center gap-1.5 text-xs text-slate-300 hover:text-emerald-300 transition-colors"
                >
                  <Upload className="w-3 h-3" />
                  Upload .log/.txt
                </button>
                {logs && (
                  <button
                    type="button"
                    onClick={handleClear}
                    className="inline-flex items-center gap-1 text-xs text-slate-400 hover:text-rose-300 transition-colors"
                  >
                    <Trash2 className="w-3 h-3" />
                    Clear logs
                  </button>
                )}
              </div>
            </div>

            {/* Primary CTA */}
            <button
              type="button"
              onClick={handleDiagnose}
              disabled={loading}
              className="w-full inline-flex items-center justify-center gap-2 py-3 px-4 rounded-xl font-semibold text-sm bg-emerald-500 hover:bg-emerald-400 disabled:bg-emerald-500/50 disabled:cursor-not-allowed text-slate-950 transition-all shadow-lg shadow-emerald-950/40"
            >
              {loading ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  Compressing &amp; Diagnosing...
                </>
              ) : (
                <>
                  <Sparkles className="w-4 h-4" />
                  Diagnose Incident
                </>
              )}
            </button>
          </section>

          {/* Right Panel: AI Diagnosis */}
          <section className="lg:col-span-7 flex flex-col gap-5">
            {/* Error Banner */}
            {error && (
              <div
                role="alert"
                className="bg-rose-500/10 border border-rose-500/40 rounded-2xl p-4 flex items-start gap-3"
              >
                <ShieldAlert className="w-5 h-5 text-rose-400 shrink-0 mt-0.5" />
                <div className="min-w-0 flex-1">
                  <h3 className="text-sm font-semibold text-rose-200">
                    Diagnosis Failed
                  </h3>
                  <p className="text-xs text-rose-300/90 mt-1 break-words">
                    {error}
                  </p>
                </div>
              </div>
            )}

            {/* Loading Skeleton */}
            {loading && !result && (
              <div className="bg-slate-900 border border-slate-800 rounded-2xl p-10 flex flex-col items-center justify-center text-center gap-4 min-h-[460px]">
                <div className="w-12 h-12 rounded-2xl bg-emerald-500/10 border border-emerald-500/30 flex items-center justify-center">
                  <Loader2 className="w-6 h-6 text-emerald-400 animate-spin" />
                </div>
                <div>
                  <h3 className="text-base font-semibold text-white">
                    Investigating log trace...
                  </h3>
                  <p className="text-sm text-slate-400 mt-1 max-w-sm">
                    Stripping ANSI noise, deduplicating repeats, and querying
                    LLaMA 3.3 70B for root cause and patch command.
                  </p>
                </div>
              </div>
            )}

            {/* Empty State */}
            {!loading && !result && (
              <div className="bg-slate-900 border border-slate-800 border-dashed rounded-2xl p-10 flex flex-col items-center justify-center text-center gap-5 min-h-[460px]">
                <div className="w-14 h-14 rounded-2xl bg-slate-950 border border-slate-800 flex items-center justify-center">
                  <SearchCode className="w-7 h-7 text-emerald-400/80" />
                </div>
                <div className="max-w-md space-y-2">
                  <h3 className="text-lg font-semibold text-white">
                    Ready to investigate your incident
                  </h3>
                  <p className="text-sm text-slate-400 leading-relaxed">
                    Paste noisy Docker or GitHub Actions logs on the left, or
                    select one of the crash presets, then click{" "}
                    <span className="text-emerald-300 font-medium">
                      Diagnose Incident
                    </span>
                    .
                  </p>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 w-full max-w-lg pt-2">
                  <div className="bg-slate-950/70 border border-slate-800 rounded-xl p-3 text-left">
                    <div className="text-xs font-semibold text-emerald-300">
                      1. Compress
                    </div>
                    <p className="text-[11px] text-slate-400 mt-1">
                      ANSI codes &amp; repeated noise stripped automatically.
                    </p>
                  </div>
                  <div className="bg-slate-950/70 border border-slate-800 rounded-xl p-3 text-left">
                    <div className="text-xs font-semibold text-amber-300">
                      2. Isolate
                    </div>
                    <p className="text-[11px] text-slate-400 mt-1">
                      Root cause pinpointed with exact verbatim evidence.
                    </p>
                  </div>
                  <div className="bg-slate-950/70 border border-slate-800 rounded-xl p-3 text-left">
                    <div className="text-xs font-semibold text-rose-300">
                      3. Patch
                    </div>
                    <p className="text-[11px] text-slate-400 mt-1">
                      Copy-paste CLI command, env fix, or Dockerfile diff.
                    </p>
                  </div>
                </div>
              </div>
            )}

            {/* Diagnosis Results */}
            {result && (
              <div className="flex flex-col gap-5">
                {/* Metric Cards */}
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                  <div className="bg-slate-900 border border-slate-800 rounded-2xl p-4">
                    <div className="flex items-center justify-between text-xs text-slate-400">
                      <span>Lines Scanned</span>
                      <FileText className="w-4 h-4 text-slate-500" />
                    </div>
                    <div className="mt-2 flex items-baseline gap-2">
                      <span className="text-2xl font-bold font-mono text-white">
                        {result.compression_stats?.original_lines ?? 0}
                      </span>
                      <span className="text-xs text-slate-500 font-mono">
                        → {result.compression_stats?.compressed_lines ?? 0} kept
                      </span>
                    </div>
                  </div>

                  <div className="bg-slate-900 border border-slate-800 rounded-2xl p-4">
                    <div className="flex items-center justify-between text-xs text-slate-400">
                      <span>Noise Removed</span>
                      <Activity className="w-4 h-4 text-emerald-400" />
                    </div>
                    <div className="mt-2 flex items-baseline gap-1">
                      <span className="text-2xl font-bold font-mono text-emerald-400">
                        {result.compression_stats?.reduction_percent ?? 0}%
                      </span>
                    </div>
                  </div>

                  <div className="bg-slate-900 border border-slate-800 rounded-2xl p-4">
                    <div className="flex items-center justify-between text-xs text-slate-400">
                      <span>Confidence Score</span>
                      <Gauge className="w-4 h-4 text-amber-400" />
                    </div>
                    <div className="mt-2 flex items-center gap-3">
                      <span className="text-2xl font-bold font-mono text-white">
                        {result.confidence_score}%
                      </span>
                      <div className="flex-1 h-2 bg-slate-800 rounded-full overflow-hidden">
                        <div
                          className={`h-full rounded-full transition-all duration-500 ${
                            result.confidence_score >= 80
                              ? "bg-emerald-400"
                              : result.confidence_score >= 55
                              ? "bg-amber-400"
                              : "bg-rose-400"
                          }`}
                          style={{ width: `${result.confidence_score}%` }}
                        />
                      </div>
                    </div>
                  </div>
                </div>

                {/* Root Cause Card */}
                <div className="bg-slate-900 border border-slate-800 rounded-2xl p-5 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h2 className="text-xs font-semibold uppercase tracking-wider text-slate-400">
                      Root Cause
                    </h2>
                    <span
                      className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-semibold border ${severityMeta.badge}`}
                    >
                      <SeverityIcon className="w-3.5 h-3.5" />
                      {result.severity}
                    </span>
                  </div>
                  <p className="text-base font-medium text-white leading-relaxed">
                    {result.root_cause}
                  </p>
                </div>

                {/* Evidence Snippet */}
                <div className="bg-slate-900 border border-slate-800 rounded-2xl p-5 space-y-3">
                  <h2 className="text-xs font-semibold uppercase tracking-wider text-slate-400">
                    Evidence Snippet
                  </h2>
                  <div className="bg-slate-950 border border-slate-800/90 rounded-xl p-4 overflow-x-auto">
                    {result.evidence_lines?.length ? (
                      <pre className="font-mono text-xs leading-relaxed text-rose-200/95 space-y-1">
                        {result.evidence_lines.map((line, index) => (
                          <div
                            key={`${index}-${line.slice(0, 12)}`}
                            className="flex gap-3"
                          >
                            <span className="text-slate-600 select-none w-5 text-right shrink-0">
                              {index + 1}
                            </span>
                            <span className="whitespace-pre-wrap break-all">
                              {line}
                            </span>
                          </div>
                        ))}
                      </pre>
                    ) : (
                      <p className="text-xs text-slate-500 font-mono">
                        No verbatim evidence lines returned.
                      </p>
                    )}
                  </div>

                  {/* Collapsible Compressed Signal Preview */}
                  {result.compressed_logs && (
                    <div className="pt-1 border-t border-slate-800/80">
                      <button
                        type="button"
                        onClick={() => setShowCompressed((prev) => !prev)}
                        className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-400 hover:text-emerald-300 transition-colors py-1"
                        aria-expanded={showCompressed}
                      >
                        {showCompressed ? (
                          <ChevronDown className="w-3.5 h-3.5" />
                        ) : (
                          <ChevronRight className="w-3.5 h-3.5" />
                        )}
                        View Compressed Signal
                        <span className="text-[11px] font-mono text-slate-500">
                          ({result.compression_stats?.compressed_lines ?? 0} lines sent)
                        </span>
                      </button>

                      {showCompressed && (
                        <div className="mt-2 bg-slate-950 border border-slate-800/90 rounded-xl p-3 max-h-64 overflow-auto">
                          <pre className="font-mono text-[11px] leading-relaxed text-slate-300 whitespace-pre-wrap break-all">
                            {result.compressed_logs}
                          </pre>
                        </div>
                      )}
                    </div>
                  )}
                </div>

                {/* Recommended Fix Card */}
                <div className="bg-slate-900 border border-slate-800 rounded-2xl p-5 space-y-4">
                  <div className="flex items-center gap-2">
                    <Wrench className="w-4 h-4 text-emerald-400" />
                    <h2 className="text-xs font-semibold uppercase tracking-wider text-slate-400">
                      Recommended Fix
                    </h2>
                  </div>
                  <p className="text-sm text-slate-300 leading-relaxed">
                    {result.fix_explanation}
                  </p>
                  <div className="rounded-xl overflow-hidden border border-slate-800 bg-slate-950">
                    <div className="flex items-center justify-between px-4 py-2 bg-slate-900/80 border-b border-slate-800">
                      <span className="text-[11px] font-mono text-slate-400">
                        patch_command
                      </span>
                      <button
                        type="button"
                        onClick={handleCopyPatch}
                        className={`inline-flex items-center gap-1.5 text-xs font-medium px-2.5 py-1 rounded-md border transition-colors ${
                          copied
                            ? "bg-emerald-500/15 text-emerald-300 border-emerald-500/40"
                            : "bg-slate-800 text-slate-200 border-slate-700 hover:bg-slate-700"
                        }`}
                      >
                        {copied ? (
                          <>
                            <Check className="w-3.5 h-3.5" />
                            Copied!
                          </>
                        ) : (
                          <>
                            <Copy className="w-3.5 h-3.5" />
                            Copy
                          </>
                        )}
                      </button>
                    </div>
                    <pre className="p-4 font-mono text-xs text-emerald-300 overflow-x-auto whitespace-pre-wrap break-words leading-relaxed">
                      <code>{result.patch_command}</code>
                    </pre>
                  </div>
                </div>
              </div>
            )}
          </section>
        </div>
      </main>
    </div>
  );
}
