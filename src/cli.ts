#!/usr/bin/env node
import { readFileSync } from "node:fs";
import { analyze, fmt, type Report } from "./analyze.ts";

const usage = [
  "Usage: sip-session-timer-doctor [trace.sip|-] [options]",
  "",
  "Options:",
  "  --json          Print the report as JSON",
  "  --until SEC     Extend observation to SEC seconds after each call's first message",
  "  --color         Colorize terminal output",
  "  --no-color      Disable colors",
  "  --help          Show this help",
  "",
  "Exit codes: 0 PASS or WARN, 1 FAIL, 64 usage or input error."
].join("\n");

function fail(s: string): never {
  console.error(s + "\n" + usage);
  process.exit(64);
}

const args = process.argv.slice(2);
let file: string | undefined;
let json = false;
let color = false;
let until: number | undefined;

for (let i = 0; i < args.length; i++) {
  const a = args[i]!;
  if (a === "--help" || a === "-h") { console.log(usage); process.exit(0); }
  else if (a === "--json") json = true;
  else if (a === "--color") color = true;
  else if (a === "--no-color") color = false;
  else if (a.startsWith("-") && a !== "-" && a !== "--until" && !a.startsWith("--until=")) fail("Unknown option: " + a);
  else if (a === "--until" || a.startsWith("--until=")) {
    const v = a === "--until" ? args[++i] : a.slice(8);
    if (v === undefined || !/^\d+(?:\.\d+)?$/.test(v) || !Number.isFinite(Number(v))) fail("--until needs a non-negative number of seconds.");
    until = Number(v);
  } else if (file !== undefined) fail("Only one trace file can be analyzed at a time.");
  else file = a;
}
if (file === undefined && process.stdin.isTTY) fail("Provide a trace file or pipe a trace to stdin.");

let input: string;
try {
  input = readFileSync(file === undefined || file === "-" ? 0 : file, "utf8");
} catch (e) {
  fail("Cannot read input: " + (e instanceof Error ? e.message : String(e)));
}
const report = analyze(input, until === undefined ? {} : { until });
if (!report.messages.length) fail("No SIP messages with Call-ID and CSeq found.");

const paint = (s: string, c: number) => color ? "\x1b[" + c + "m" + s + "\x1b[0m" : s;

function render(r: Report): string {
  const out: string[] = [];
  for (const w of r.warnings) out.push(paint("WARN", 33) + " " + w);
  for (const c of r.calls) {
    out.push(paint("Call-ID: " + c.callId, 36));
    out.push("  Time       Message                     Timer headers");
    for (const m of r.messages.filter((x) => x.callId === c.callId).sort((a, b) =>
      a.time !== null && b.time !== null ? a.time - b.time || a.index - b.index : a.index - b.index)) {
      const fields: string[] = [];
      if (m.sessionExpires) fields.push("Session-Expires=" + m.sessionExpires.raw);
      if (m.minSe !== null) fields.push("Min-SE=" + m.minSe);
      if (m.supportedTimer) fields.push("Supported:timer");
      if (m.requireTimer) fields.push("Require:timer");
      if (m.proxyRequireTimer) fields.push("Proxy-Require:timer");
      const time = fmt(m.time === null || c.origin === null ? null : m.time - c.origin);
      const label = m.response ? m.status + " (" + m.cseq + " " + m.method + ")" : m.method + " (" + m.cseq + ")";
      out.push("  " + time.padEnd(11) + label.padEnd(28) + fields.join("  "));
    }
    for (const d of c.dialogs) {
      out.push(paint("  Dialog " + d.id, 36));
      for (const w of d.windows) {
        out.push("    From " + fmt(w.start) + ": " + w.seconds + "s, refresher=" + (w.refresherParam ?? "?") +
          " -> " + (w.refresher ?? "unknown"));
        out.push("      refresh due " + fmt(w.refreshDue) + " | expiry BYE " + fmt(w.byeDue) + " | expires " + fmt(w.expires));
      }
      if (d.endedAt !== null) out.push("    Ended at " + fmt(d.endedAt));
      else if (!d.timerActive) out.push("    No negotiated session timer active");
    }
    const findings = [...c.findings, ...c.dialogs.flatMap((d) => d.findings.map((f) =>
      c.dialogs.length > 1 ? { ...f, message: "[dialog " + d.id + "] " + f.message } : f))];
    const rank = { FAIL: 0, WARN: 1, INFO: 2 };
    findings.sort((a, b) => rank[a.severity] - rank[b.severity]);
    if (findings.length) out.push("  Findings:");
    for (const f of findings) {
      const col = f.severity === "FAIL" ? 31 : f.severity === "WARN" ? 33 : 2;
      out.push("    " + paint(f.severity, col) + " " + f.code + ": " + f.message);
    }
    out.push("");
  }
  out.push(paint("Verdict: " + r.verdict, r.verdict === "FAIL" ? 31 : r.verdict === "WARN" ? 33 : 32));
  return out.flatMap((raw) => {
    const l = raw.trimEnd();
    // Preserve plain wrapping; color codes have zero displayed width.
    const visible = (v: string) => v.replace(/\x1b\[[0-9;]*m/g, "");
    if (visible(l).length <= 112) return [l];
    const lines: string[] = [];
    let current = "";
    for (const word of l.trimStart().split(/\s+/)) {
      if (!current) current = l.slice(0, l.length - l.trimStart().length) + word;
      else if (visible(current + " " + word).length > 112) {
        lines.push(current);
        current = "      " + word;
      } else current += " " + word;
    }
    if (current) lines.push(current);
    // Restore color at the beginning of continued lines.
    let active = "";
    return lines.map((part) => {
      const result = active + part;
      for (const m of part.matchAll(/\x1b\[[0-9;]*m/g)) active = m[0] === "\x1b[0m" ? "" : m[0];
      return result;
    });
  }).join("\n");
}

console.log(json ? JSON.stringify(report, null, 2) : render(report));
process.exitCode = report.verdict === "FAIL" ? 1 : 0;
