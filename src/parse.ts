export interface TimerHeader {
  seconds: number;
  refresher: "uac" | "uas" | null;
  raw: string;
  valid: boolean;
}

export interface SipMessage {
  index: number;
  start: string;
  response: boolean;
  method: string | null;
  status: number | null;
  uri: string | null;
  headers: { name: string; value: string }[];
  time: number | null;
  callId: string;
  cseq: number;
  fromTag: string | null;
  toTag: string | null;
  sessionExpires: TimerHeader | null;
  minSe: number | null;
  supportedTimer: boolean;
  requireTimer: boolean;
  proxyRequireTimer: boolean;
}

export interface Trace {
  messages: SipMessage[];
  end: number | null;
  warnings: string[];
}

const COMPACT: Record<string, string> = {
  v: "via", f: "from", t: "to", i: "call-id", m: "contact",
  l: "content-length", c: "content-type", k: "supported", x: "session-expires",
};

const REQ = /^([A-Z]+)\s+(\S+)\s+SIP\/2\.0$/;
const RES = /^SIP\/2\.0\s+(\d{3})(?:\s+(.*))?$/;

export function h(m: SipMessage, name: string): string | undefined {
  return m.headers.find((x) => x.name === name)?.value;
}
export function all(m: SipMessage, name: string): string[] {
  return m.headers.filter((x) => x.name === name).map((x) => x.value);
}

// Split comma-separated header values without splitting quoted names or URIs.
export function splitList(values: string[]): string[] {
  const out: string[] = [];
  for (const value of values) {
    let cur = "", angle = false, quote = false, escaped = false;
    for (const ch of value) {
      if (escaped) { cur += ch; escaped = false; continue; }
      if (ch === "\\" && quote) { escaped = true; cur += ch; continue; }
      if (ch === '"') quote = !quote;
      if (!quote && ch === "<") angle = true;
      if (!quote && ch === ">") angle = false;
      if (ch === "," && !angle && !quote) {
        if (cur.trim()) out.push(cur.trim());
        cur = "";
      } else cur += ch;
    }
    if (cur.trim()) out.push(cur.trim());
  }
  return out;
}

export function tag(value: string | undefined): string | null {
  if (!value) return null;
  const outside = value.replace(/"[^"]*"/g, "").replace(/<[^>]*>/g, "");
  return /;\s*tag\s*=\s*([^;\s>,]+)/i.exec(outside)?.[1] ?? null;
}

export function options(m: SipMessage, name: string): string[] {
  return splitList(all(m, name)).map((x) => x.toLowerCase());
}

export function parseTimer(raw: string): TimerHeader {
  const parts = raw.split(";").map((x) => x.trim());
  const value = parts[0] ?? "";
  let valid = /^\d+$/.test(value);
  let refresher: "uac" | "uas" | null = null;
  for (const p of parts.slice(1)) {
    const m = /^refresher\s*=\s*(.*)$/i.exec(p);
    if (m) {
      const r = (m[1] ?? "").trim().toLowerCase();
      if (r === "uac" || r === "uas") refresher = r;
      else valid = false;
    }
  }
  const seconds = valid || /^\d+$/.test(value) ? Number(value) : NaN;
  if (!Number.isSafeInteger(seconds)) valid = false;
  return { seconds, refresher, raw, valid };
}

type Kind = "absolute" | "clock" | "relative";
interface Stamp { value: number; kind: Kind; }

const TIME = /(?:\+\d+(?:\.\d+)?s?\b)|(?:\d{4}-\d{2}-\d{2}[T ]\d{2}:\d{2}:\d{2}(?:[.,]\d+)?(?:Z|[+-]\d{2}:?\d{2})?)|(?:\b\d{2}:\d{2}:\d{2}(?:[.,]\d+)?)/;

function decodeTime(s: string): Stamp | null {
  if (s.startsWith("+")) return { value: Number(s.slice(1).replace(/s$/, "")), kind: "relative" };
  const norm = s.replace(",", ".");
  if (/^\d{4}-/.test(norm)) {
    let iso = norm.replace(" ", "T");
    if (!/(Z|[+-]\d{2}:?\d{2})$/i.test(iso.slice(19))) iso += "Z";
    const ms = Date.parse(iso);
    return Number.isFinite(ms) ? { value: ms / 1000, kind: "absolute" } : null;
  }
  const m = /^(\d{2}):(\d{2}):(\d{2}(?:\.\d+)?)$/.exec(norm);
  if (!m) return null;
  const hh = Number(m[1]), mm = Number(m[2]), ss = Number(m[3]);
  if (hh > 23 || mm > 59 || ss >= 61) return null;
  return { value: hh * 3600 + mm * 60 + ss, kind: "clock" };
}

function findTime(line: string): Stamp | null {
  // Only metadata lines reach this function; SIP headers are never scanned for time.
  const m = TIME.exec(line);
  return m ? decodeTime(m[0]) : null;
}

function sipStart(s: string): boolean {
  return REQ.test(s.trim()) || RES.test(s.trim());
}

// A timestamp may also prefix the SIP start line itself.
function inlineStart(line: string): { start: string; stamp: Stamp } | null {
  const m = /^\s*\[?([^\]]+?)\]?\s+((?:SIP\/2\.0\s+\d{3}.*)|(?:[A-Z]+\s+\S+\s+SIP\/2\.0))\s*$/.exec(line);
  if (!m || !sipStart(m[2] ?? "")) return null;
  const t = decodeTime((m[1] ?? "").trim());
  return t ? { start: (m[2] ?? "").trim(), stamp: t } : null;
}

export function parseTrace(text: string): Trace {
  const lines = text.replace(/\r\n?/g, "\n").replace(/\x1b\[[0-9;]*m/g, "").split("\n");
  const messages: SipMessage[] = [];
  const warnings: string[] = [];
  let pending: Stamp | null = null;
  let firstKind: Kind | null = null;
  let lastClock: number | null = null;
  let day = 0;

  // Normalize every timestamp below, after collecting them in file order.
  type Raw = { start: string; headers: SipMessage["headers"]; stamp: Stamp | null };
  const events: ({ msg: Raw } | { end: Stamp })[] = [];

  for (let i = 0; i < lines.length; i++) {
    const line = (lines[i] ?? "").trimEnd();
    const inline = sipStart(line) ? null : inlineStart(line);
    if (sipStart(line) || inline) {
      const start = inline ? inline.start : line.trim();
      const stamp = inline ? inline.stamp : pending;
      pending = null;
      const headers: SipMessage["headers"] = [];
      while (i + 1 < lines.length) {
        const next = (lines[i + 1] ?? "").trimEnd();
        if (!next || sipStart(next) || inlineStart(next)) break;
        if (/^[ \t]/.test(next) && headers.length) {
          headers[headers.length - 1]!.value += " " + next.trim();
          i++;
          continue;
        }
        const hm = /^([A-Za-z][A-Za-z0-9-]*)\s*:\s*(.*)$/.exec(next);
        if (!hm) break;
        const n = hm[1]!.toLowerCase();
        headers.push({ name: COMPACT[n] ?? n, value: hm[2]!.trim() });
        i++;
      }
      events.push({ msg: { start, headers, stamp } });
      continue;
    }
    if (!line.trim()) continue;
    const end = /^\s*(?:#\s*)?(?:end|capture end)\s*:\s*(.+)$/i.exec(line);
    if (end) {
      const endStamp = findTime(end[1] ?? "");
      if (endStamp) events.push({ end: endStamp });
      continue;
    }
    // Metadata is limited to lines beginning with a timestamp, a bracketed
    // timestamp, or a capture label. This avoids treating SDP as metadata.
    if (/^\s*(?:\[|\+?\d|(?:#\s*)?(?:time|timestamp)\s*:)/i.test(line)) {
      const t = findTime(line);
      if (t) pending = t;
    }
  }

  function normalize(s: Stamp | null): number | null {
    if (!s) return null;
    if (firstKind === null) firstKind = s.kind;
    if (s.kind !== firstKind) {
      warnings.push("Mixed timestamp formats: a timestamp was ignored. Use one format per trace.");
      return null;
    }
    if (s.kind === "clock") {
      if (lastClock !== null) {
        const diff = s.value - lastClock;
        if (diff < -43200) day++;
        else if (diff > 43200 && day > 0) {
          // Slightly out-of-order packet from before midnight.
          return s.value + (day - 1) * 86400;
        }
      }
      lastClock = s.value;
      return s.value + day * 86400;
    }
    return s.value;
  }

  let end: number | null = null;
  for (const e of events) {
    if ("end" in e) { end = normalize(e.end); continue; }
    const { start, headers, stamp } = e.msg;
    const get = (n: string) => headers.find((x) => x.name === n)?.value;
    const req = REQ.exec(start), res = RES.exec(start);
    const cs = /^(\d+)\s+([A-Z]+)$/i.exec(get("cseq") ?? "");
    const se = get("session-expires");
    const ms = get("min-se");
    let minSe: number | null = null;
    if (ms !== undefined) {
      const v = (ms.split(";")[0] ?? "").trim();
      minSe = /^\d+$/.test(v) ? Number(v) : NaN;
    }
    const m: SipMessage = {
      index: messages.length + 1,
      start,
      response: !!res,
      method: req ? req[1]! : cs ? cs[2]!.toUpperCase() : null,
      status: res ? Number(res[1]) : null,
      uri: req ? req[2]! : null,
      headers,
      time: normalize(stamp),
      callId: get("call-id") ?? "",
      cseq: cs ? Number(cs[1]) : NaN,
      fromTag: tag(get("from")),
      toTag: tag(get("to")),
      sessionExpires: se !== undefined ? parseTimer(se) : null,
      minSe,
      supportedTimer: false,
      requireTimer: false,
      proxyRequireTimer: false,
    };
    m.supportedTimer = options(m, "supported").includes("timer");
    m.requireTimer = options(m, "require").includes("timer");
    m.proxyRequireTimer = options(m, "proxy-require").includes("timer");
    if (!m.callId || !cs) warnings.push("Message #" + m.index + " has no usable Call-ID or CSeq and was ignored.");
    else messages.push(m);
  }
  return { messages, end, warnings };
}
