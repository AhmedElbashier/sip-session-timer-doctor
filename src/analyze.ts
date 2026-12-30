import { all, h, parseTrace, splitList, type SipMessage } from "./parse.ts";

export type Party = "caller" | "callee";
export type Severity = "FAIL" | "WARN" | "INFO";
export interface Finding { severity: Severity; code: string; message: string; messages: number[]; }
export interface Window {
  start: number | null;
  seconds: number;
  refresher: Party | null;
  refresherParam: "uac" | "uas" | null;
  refreshDue: number | null;
  byeDue: number | null;
  expires: number | null;
  message: number;
}
export interface DialogReport {
  id: string;
  windows: Window[];
  timerActive: boolean;
  endedAt: number | null;
  recordRoute: string[];
  findings: Finding[];
}
export interface CallReport {
  callId: string;
  origin: number | null;
  dialogs: DialogReport[];
  findings: Finding[];
}
export interface Report {
  verdict: "PASS" | "WARN" | "FAIL";
  messages: SipMessage[];
  calls: CallReport[];
  warnings: string[];
}
export interface Options { until?: number; }

export function deadlines(start: number, seconds: number) {
  return {
    refreshDue: start + seconds / 2,
    byeDue: start + seconds - Math.min(32, seconds / 3),
    expires: start + seconds,
  };
}

export function fmt(n: number | null | undefined): string {
  if (n === null || n === undefined || !Number.isFinite(n)) return "?";
  return "+" + String(Math.round(n * 1000) / 1000) + "s";
}

const other = (p: Party): Party => p === "caller" ? "callee" : "caller";
const refreshable = (m: SipMessage) => m.method === "INVITE" || m.method === "UPDATE";
const is2xx = (m: SipMessage) => m.response && m.status !== null && m.status >= 200 && m.status < 300;
const unique = <T>(xs: T[]) => [...new Set(xs)];

export function contactHost(contact: string | undefined): string | null {
  if (!contact) return null;
  const uri = /<([^>]+)>/.exec(contact)?.[1] ?? contact;
  const m = /sips?:(?:[^@>]*@)?(\[[^\]]+\]|[^:;>,?]+)/i.exec(uri);
  return m ? m[1]!.replace(/^\[|\]$/g, "").toLowerCase() : null;
}

export function privateHost(host: string | null): boolean {
  if (!host) return false;
  const p = host.split(".").map(Number);
  if (/^\d+\.\d+\.\d+\.\d+$/.test(host) && p.every((x) => x >= 0 && x <= 255)) {
    const a = p[0]!, b = p[1]!;
    return a === 10 || a === 127 || (a === 172 && b >= 16 && b <= 31) ||
      (a === 192 && b === 168) || (a === 169 && b === 254) || (a === 100 && b >= 64 && b <= 127);
  }
  return host === "::1" || /^f[cd][0-9a-f]{0,2}:/.test(host) || /^fe[89ab][0-9a-f]:/.test(host);
}

function routeUri(s: string): string {
  return (/<([^>]+)>/.exec(s)?.[1] ?? s.split(";")[0] ?? s).trim().toLowerCase();
}
function routeHost(s: string): string {
  const u = routeUri(s);
  return contactHost("<" + u + ">") ?? u;
}

interface Transaction {
  key: string;
  requests: SipMessage[];
  responses: SipMessage[];
}

export function analyze(text: string, opts: Options = {}): Report {
  const trace = parseTrace(text);
  const groups = new Map<string, SipMessage[]>();
  for (const m of trace.messages) {
    const g = groups.get(m.callId);
    if (g) g.push(m); else groups.set(m.callId, [m]);
  }
  const calls: CallReport[] = [];

  for (const [callId, input] of groups) {
    const msgs = [...input];
    if (msgs.every((m) => m.time !== null)) msgs.sort((a, b) => a.time! - b.time! || a.index - b.index);
    const first = msgs[0]!;
    const origin = msgs.find((m) => m.time !== null)?.time ?? null;
    const rel = (t: number | null): number | null => t === null || origin === null ? null : t - origin;
    const call: CallReport = { callId, origin, dialogs: [], findings: [] };
    calls.push(call);

    type D = {
      report: DialogReport;
      windowsRaw: Window[];
      contacts: Record<Party, string | null>;
      ended: boolean;
      attempts: { tx: Transaction; msg: SipMessage; sender: Party }[];
      active: boolean;
    };
    const dialogs = new Map<string, D>();

    const initial = msgs.find((m) => !m.response && m.method === "INVITE" && !m.toTag)
      ?? msgs.find((m) => !m.response && m.method === "INVITE")
      ?? msgs.find((m) => !m.response);
    const initialResponse = msgs.find((m) => m.response);
    const callerTag = initial ? initial.fromTag : initialResponse?.fromTag ?? null;

    const sender = (m: SipMessage): Party => {
      if (callerTag && m.fromTag) {
        if (m.fromTag === callerTag) return "caller";
        return "callee";
      }
      const ref = initial ?? initialResponse;
      if (ref && h(m, "from") && h(ref, "from")) {
        return routeUri(h(m, "from")!) === routeUri(h(ref, "from")!) ? "caller" : "callee";
      }
      return "caller";
    };
    const dialogId = (m: SipMessage): string =>
      (sender(m) === "caller" ? m.toTag : m.fromTag) ?? "unknown";

    const add = (target: Finding[], severity: Severity, code: string, message: string, ...ms: SipMessage[]) => {
      const existing = target.find((f) => f.code === code && f.message === message);
      if (existing) return;
      target.push({ severity, code, message, messages: unique(ms.map((m) => m.index)) });
    };
    const targetFor = (m: SipMessage): Finding[] => dialogs.get(dialogId(m))?.report.findings ?? call.findings;

    const txs = new Map<string, Transaction>();
    const keyOf = (m: SipMessage) => [sender(m), m.fromTag ?? "", m.cseq, m.method ?? ""].join("|");
    const getTx = (m: SipMessage): Transaction => {
      const k = keyOf(m);
      let t = txs.get(k);
      if (!t) { t = { key: k, requests: [], responses: [] }; txs.set(k, t); }
      return t;
    };

    const pending422 = new Map<string, { min: number; response: SipMessage }>();
    const rejected422 = new Map<string, SipMessage[]>();
    const max422 = new Map<string, number>();
    const successful = new Set<string>();
    const observed = new Set<string>();

    let captureEnd: number | null = trace.end;
    for (const m of msgs) if (m.time !== null && (captureEnd === null || m.time > captureEnd)) captureEnd = m.time;
    if (opts.until !== undefined && origin !== null) {
      const t = origin + opts.until;
      if (captureEnd === null || t > captureEnd) captureEnd = t;
    }

    function validate(m: SipMessage) {
      const f = targetFor(m);
      const se = m.sessionExpires;
      if (se) {
        if (!se.valid) add(f, "FAIL", "INVALID_SESSION_EXPIRES", "Invalid Session-Expires: " + se.raw, m);
        else {
          if (se.seconds < 90) add(f, "FAIL", "BELOW_ABSOLUTE_MINIMUM", "Session-Expires " + se.seconds + " is below the 90-second minimum.", m);
          if (!m.response && m.minSe !== null && se.seconds < m.minSe)
            add(f, "WARN", "SESSION_BELOW_MIN_SE", "Request Session-Expires " + se.seconds + " is below its Min-SE " + m.minSe + ".", m);
        }
      }
      if (m.minSe !== null) {
        if (!Number.isFinite(m.minSe) || m.minSe < 90)
          add(f, "FAIL", "INVALID_MIN_SE", "Invalid Min-SE: " + (h(m, "min-se") ?? "") + "; the minimum is 90 seconds.", m);
        if (m.response && m.status !== 422)
          add(f, "WARN", "UNEXPECTED_MIN_SE", "Min-SE appears in a response other than 422.", m);
      }
      if (refreshable(m) && !m.response && (m.requireTimer || m.proxyRequireTimer)) {
        if (!m.supportedTimer)
          add(f, "WARN", "REQUIRE_WITHOUT_SUPPORTED", "Request requires timer but does not list timer in Supported.", m);
        add(f, "INFO", "TIMER_REQUIRED", "Request uses Require or Proxy-Require: timer; RFC 4028 does not recommend requiring the extension.", m);
      }
    }

    function checkExpiry(d: D, through: number | null, ending: SipMessage | null) {
      if (!d.active) return;
      const w = d.windowsRaw[d.windowsRaw.length - 1];
      if (!w || w.start === null) return;
      if (through === null) {
        add(d.report.findings, "WARN", "MISSING_TIMESTAMP", "Cannot evaluate this timer because timestamps are missing.");
        return;
      }
      const attempts = d.attempts;
      const f = d.report.findings;
      const who = w.refresher ?? "the refresher";
      const deadline = w.byeDue!;
      const noSuccess = attempts.length === 0
        ? "No refresh request was captured after the last successful negotiation."
        : "A refresh was attempted, but no successful refresh response was captured.";

      if (through >= deadline) {
        const matched = ending !== null;
        const code = attempts.length ? "REFRESH_NOT_COMPLETED" : "MISSING_REFRESH";
        const detail = matched
          ? "BYE by " + sender(ending!) + " at " + fmt(rel(ending!.time)) + ", at or after the recommended expiry BYE time " + fmt(rel(w.byeDue)) + "."
          : "Capture reached " + fmt(rel(through)) + "; recommended expiry BYE time was " + fmt(rel(w.byeDue)) + ".";
        add(f, "FAIL", code, "Session expected a refresh from " + who + " at " + fmt(rel(w.refreshDue)) + ". " + noSuccess + " " + detail,
          ...attempts.map((a) => a.msg), ...(ending ? [ending] : []));
      } else if (!ending && through >= w.refreshDue! && attempts.length === 0) {
        add(f, "WARN", "REFRESH_OVERDUE", "Recommended refresh by " + who + " at " + fmt(rel(w.refreshDue)) + " was not captured by " + fmt(rel(through)) + ". The session had not yet reached its expiry deadline.");
      } else if (!ending && attempts.length === 0) {
        add(f, "INFO", "CAPTURE_INCOMPLETE", "Capture ended at " + fmt(rel(through)) + ", before the next recommended refresh at " + fmt(rel(w.refreshDue)) + ". Use --until to extend the observation window if the capture covered more time.");
      }
    }

    for (const m of msgs) {
      const tx = getTx(m);
      if (!m.response && m.method === "ACK") continue;

      if (!m.response) {
        const duplicate = tx.requests.length > 0;
        tx.requests.push(m);
        const signature = JSON.stringify([m.start, h(m, "session-expires"), h(m, "min-se"), m.supportedTimer, m.requireTimer, m.proxyRequireTimer, keyOf(m)]);
        if (!observed.has(signature)) {
          observed.add(signature);
          if (refreshable(m)) validate(m);
        }
        const d = dialogs.get(dialogId(m));

        if (refreshable(m) && !duplicate) {
          const s = sender(m);
          const pkey = s + "|" + (m.toTag ? dialogId(m) : "initial");
          const p = pending422.get(pkey);
          if (p) {
            const problems: string[] = [];
            if (m.minSe === null || m.minSe < p.min) problems.push("Min-SE should be at least " + p.min);
            if (m.sessionExpires && m.sessionExpires.seconds < p.min) problems.push("Session-Expires " + m.sessionExpires.seconds + " is still below " + p.min);
            if (problems.length)
              add(d?.report.findings ?? call.findings, "FAIL", "INVALID_422_RETRY", "Retry CSeq " + m.cseq + " after 422: " + problems.join("; ") + ".", p.response, m);
            else
              add(d?.report.findings ?? call.findings, "INFO", "RETRY_422", "Retry CSeq " + m.cseq + " carries Min-SE " + m.minSe + " after the 422.", p.response, m);
            pending422.delete(pkey);
          }
        }

        if (refreshable(m) && !duplicate && d && !d.ended) {
          const s = sender(m);
          const w = d.windowsRaw[d.windowsRaw.length - 1];
          if (d.active && w) {
            d.attempts.push({ tx, msg: m, sender: s });
            if (w.refresher && s !== w.refresher)
              add(d.report.findings, "WARN", "OTHER_SIDE_REFRESH", "The " + s + " sent " + m.method + " at " + fmt(rel(m.time)) + ", while the negotiated refresher was the " + w.refresher + ". Any successful in-dialog INVITE or UPDATE can still refresh the session.", m);
            if (m.time !== null && w.expires !== null && m.time > w.expires)
              add(d.report.findings, "FAIL", "LATE_REFRESH", m.method + " sent at " + fmt(rel(m.time)) + " after expiration " + fmt(rel(w.expires)) + ".", m);
          }
          if (d.report.recordRoute.length) {
            const routes = splitList(all(m, "route")).map(routeHost);
            const missing = d.report.recordRoute.map(routeHost).filter((x) => !routes.includes(x));
            if (missing.length) {
              // Only flag the first observed copy here; other capture copies are
              // not used because the first hop can strip its own Route header.
              add(d.report.findings, "WARN", "REFRESH_ROUTE_MISSING", m.method + " at " + fmt(rel(m.time)) + " does not list recorded route host(s): " + unique(missing).join(", ") + ". Check whether this copy was captured after a proxy removed its Route.", m);
            }
          }
        }

        if (m.method === "BYE" && d && !d.ended) {
          checkExpiry(d, m.time, m);
          d.ended = true;
          d.report.endedAt = rel(m.time);
          if (d.active) {
            const w = d.windowsRaw[d.windowsRaw.length - 1];
            if (w && m.time !== null && w.byeDue !== null && m.time < w.byeDue) {
              const priorFailures = d.attempts.flatMap((a) => a.tx.responses).filter((r) => r.status === 408 || r.status === 481);
              if (!priorFailures.length)
                add(d.report.findings, "INFO", "NORMAL_BYE", "BYE by " + sender(m) + " at " + fmt(rel(m.time)) + ", before the recommended expiry time.", m);
            }
          }
        }
        continue;
      }

      // Responses
      tx.responses.push(m);
      if (m.status === null || m.status < 200) continue;
      const req = tx.requests[tx.requests.length - 1];
      const firstReq = tx.requests[0];

      if (refreshable(m) && m.status === 422) {
        const rk = tx.key + "|422|" + (m.toTag ?? "") + "|" + String(m.minSe);
        if (observed.has(rk)) continue;
        observed.add(rk);
        validate(m);
        const s = sender(m);
        const d = dialogs.get(dialogId(m));
        const f = d?.report.findings ?? call.findings;
        if (m.minSe === null)
          add(f, "FAIL", "422_WITHOUT_MIN_SE", "422 Session Interval Too Small has no Min-SE header.", m);
        const min = m.minSe !== null && Number.isFinite(m.minSe) ? m.minSe : 0;
        const pk = s + "|" + (m.toTag && d ? dialogId(m) : "initial");
        // A 422 always creates a To tag; it only identifies an existing dialog
        // when the corresponding request already had one.
        const requestInDialog = !!firstReq?.toTag;
        const key = requestInDialog && d ? s + "|" + dialogId(m) : s + "|initial";
        void pk;
        const largest = Math.max(max422.get(key) ?? 0, min);
        max422.set(key, largest);
        pending422.set(key, { min: largest, response: m });
        const listKey = key;
        const list = rejected422.get(listKey) ?? [];
        list.push(m);
        rejected422.set(listKey, list);
        if (list.length === 1)
          add(f, "INFO", "INTERVAL_REJECTED", "422 rejected CSeq " + m.cseq + "; returned Min-SE " + (m.minSe ?? "missing") + ".", m);
        if (list.length === 2)
          add(f, "WARN", "422_LOOP", "Repeated 422 responses: the request was rejected more than once. Several rejections can occur with different proxies, but repeated unchanged retries will not establish a timer.", ...list);
        continue;
      }

      if (refreshable(m) && m.status >= 300) {
        const d = dialogs.get(dialogId(m));
        const f = d?.report.findings ?? call.findings;
        if (d && !d.ended)
          add(f, m.status === 408 || m.status === 481 ? "FAIL" : "WARN", "REFRESH_FAILED",
            m.method + " CSeq " + m.cseq + " received " + m.status + " at " + fmt(rel(m.time)) + "; the session timer was not extended." +
            (m.status === 408 || m.status === 481 ? " RFC 4028 says the sender of the refresh sends BYE." : ""), m);
        else if (!d)
          add(f, "INFO", "CALL_NOT_ANSWERED", m.method + " CSeq " + m.cseq + " received " + m.status + ".", m);
        continue;
      }

      if (!refreshable(m) || !is2xx(m)) continue;
      const id = dialogId(m);
      const sk = tx.key + "|" + id;
      if (successful.has(sk)) {
        const prior = tx.responses.find((r) => is2xx(r) && dialogId(r) === id);
        if (prior && prior !== m) {
          const a = prior.sessionExpires?.raw ?? null, b = m.sessionExpires?.raw ?? null;
          if (a !== b && a !== null && b !== null)
            add(targetFor(m), "WARN", "SESSION_EXPIRES_CHANGED", "Copies of the same 2xx carry different Session-Expires values: " + a + " and " + b + ".", prior, m);
          if (a === null && b !== null)
            add(targetFor(m), "WARN", "SESSION_EXPIRES_DIFFERS_BETWEEN_COPIES", "One copy of this 2xx has no Session-Expires and a later copy has " + b + ". A proxy may insert Session-Expires when the UAS does not support timers. Analyze the capture point closest to the client.", prior, m);
        }
        continue;
      }
      successful.add(sk);
      let d = dialogs.get(id);
      if (d?.ended) continue;

      if (!d) {
        // An UPDATE before the initial answer can negotiate an early session.
        // Track it as well; both INVITE and UPDATE are session refresh requests.
        const report: DialogReport = { id, windows: [], timerActive: false, endedAt: null, recordRoute: [], findings: [] };
        const rr = splitList(all(m, "record-route"));
        report.recordRoute = rr;
        d = { report, windowsRaw: [], contacts: { caller: null, callee: null }, ended: false, attempts: [], active: false };
        // Don't count route warning state until refresh occurs.
        dialogs.set(id, d);
        call.dialogs.push(report);

        const requestRoutes = unique(tx.requests.flatMap((r) => splitList(all(r, "record-route"))));
        const proxied = tx.requests.some((r) => splitList(all(r, "via")).length > 1);
        if (requestRoutes.length && !rr.length)
          add(report.findings, "WARN", "RECORD_ROUTE_LOST", "The request contains Record-Route, but the successful response does not.", ...tx.requests, m);
        else if (requestRoutes.length) {
          const returned = rr.map(routeHost);
          const lost = requestRoutes.map(routeHost).filter((x) => !returned.includes(x));
          if (lost.length)
            add(report.findings, "WARN", "RECORD_ROUTE_LOST", "Successful response is missing recorded route host(s): " + unique(lost).join(", ") + ".", ...tx.requests, m);
        }
        if (!rr.length) {
          if (proxied)
            add(report.findings, "WARN", "NO_RECORD_ROUTE", "The initial request passed through a proxy (multiple Via headers), but the successful response has no Record-Route. Mid-dialog requests may bypass that proxy.", ...tx.requests, m);
          else
            add(report.findings, "INFO", "NO_RECORD_ROUTE", "No Record-Route in the successful response. This is normal for a direct call or a separate B2BUA leg; check the proxy or SBC if it was supposed to remain on the signalling path.", m);
        }
        const s = sender(m);
        const rc = firstReq ? h(firstReq, "contact") : undefined;
        const cc = h(m, "contact");
        d.contacts[s] = rc ?? null;
        d.contacts[other(s)] = cc ?? null;
        // Prefer the furthest captured request copy: a B2BUA would use another
        // Call-ID, while a proxy may rewrite Contact within the same dialog.
        const forwarded = tx.requests.length ? h(tx.requests[tx.requests.length - 1]!, "contact") : undefined;
        if (forwarded) d.contacts[s] = forwarded;
      } else if (d.active) {
        const old = d.windowsRaw[d.windowsRaw.length - 1]!;
        if (m.time !== null && old.expires !== null && m.time > old.expires)
          add(d.report.findings, "FAIL", "LATE_REFRESH", "Successful refresh at " + fmt(rel(m.time)) + " arrived after the previous session expired at " + fmt(rel(old.expires)) + ".", m);
      }

      validate(m);
      const s = sender(m);
      if (req && h(req, "contact")) d.contacts[s] = h(req, "contact")!;
      if (h(m, "contact")) d.contacts[other(s)] = h(m, "contact")!;

      d.attempts = [];
      const se = m.sessionExpires;
      if (!se) {
        const wasActive = d.active;
        d.active = false;
        d.report.timerActive = false;
        let note = wasActive
          ? "Successful response has no Session-Expires; the negotiated session timer is now off."
          : "Successful response has no Session-Expires; no session timer was negotiated.";
        if (!wasActive && req?.sessionExpires && !m.requireTimer)
          note += " The requesting side may still choose to refresh locally if it requested a timer (RFC 4028 section 7.2).";
        add(d.report.findings, m.requireTimer ? "FAIL" : "INFO", m.requireTimer ? "REQUIRE_WITHOUT_SESSION_EXPIRES" : "NO_SESSION_TIMER",
          m.requireTimer ? "Successful response requires timer but has no Session-Expires." : note, m);
        continue;
      }
      if (!se.valid) {
        d.active = false;
        d.report.timerActive = false;
        continue;
      }

      const refresher: Party | null = se.refresher === "uac" ? s : se.refresher === "uas" ? other(s) : null;
      const f = d.report.findings;
      if (!refresher)
        add(f, "WARN", "MISSING_REFRESHER", "Successful response does not identify a valid refresher parameter.", m);
      if (se.refresher === "uac" && !m.requireTimer)
        add(f, "WARN", "MISSING_REQUIRE_TIMER", "Successful response assigns refreshing to the UAC but does not contain Require: timer.", m);

      if (req?.sessionExpires?.valid) {
        if (se.seconds > req.sessionExpires.seconds)
          add(f, "WARN", "INTERVAL_INCREASED", "Successful response increased Session-Expires from " + req.sessionExpires.seconds + " to " + se.seconds + ".", req, m);
        if (req.sessionExpires.refresher && se.refresher && req.sessionExpires.refresher !== se.refresher)
          add(f, "WARN", "REFRESHER_OVERRIDE", "Request selected refresher=" + req.sessionExpires.refresher + ", but the response selected " + se.refresher + ".", req, m);
      }
      if (req && m.method === "INVITE" || req && m.method === "UPDATE") {
        const floor = req.minSe ?? 90;
        if (se.seconds < floor)
          add(f, "WARN", "RESPONSE_BELOW_MIN_SE", "Negotiated Session-Expires " + se.seconds + " is below the request minimum " + floor + ".", req, m);
      }

      const dl = m.time === null ? { refreshDue: null, byeDue: null, expires: null } : deadlines(m.time, se.seconds);
      const w: Window = { start: m.time, seconds: se.seconds, refresher, refresherParam: se.refresher, ...dl, message: m.index };
      d.windowsRaw.push(w);
      d.active = true;
      d.report.timerActive = true;
      d.report.windows.push({ ...w, start: rel(w.start), refreshDue: rel(w.refreshDue), byeDue: rel(w.byeDue), expires: rel(w.expires) });
    }

    for (const d of dialogs.values()) {
      if (!d.ended) checkExpiry(d, captureEnd, null);
      if (d.windowsRaw.length && msgs.some((m) => m.time === null))
        add(d.report.findings, "WARN", "MISSING_TIMESTAMP", "One or more messages have no timestamp; timing results may be incomplete.");

      const refresherRoles = unique(d.windowsRaw.map((w) => w.refresher).filter((x): x is Party => x !== null));
      for (let i = 1; i < d.windowsRaw.length; i++) {
        const a = d.windowsRaw[i - 1]!, b = d.windowsRaw[i]!;
        if (a.refresher && b.refresher && a.refresher !== b.refresher)
          add(d.report.findings, "INFO", "REFRESHER_CHANGED", "Refresher changed from " + a.refresher + " to " + b.refresher + " at " + fmt(rel(b.start)) + ".");
      }
      for (const r of refresherRoles) {
        for (const p of ["caller", "callee"] as Party[]) {
          const host = contactHost(d.contacts[p] ?? undefined);
          if (privateHost(host)) {
            const destination = p !== r;
            add(d.report.findings, "WARN", "PRIVATE_CONTACT",
              "The " + p + " Contact uses private address " + host + "; refresher is the " + r + ". " +
              (destination
                ? "The refresher sends to this Contact through its route set, so verify that the proxy or SBC forwards refresh requests through NAT."
                : "Verify that the proxy or SBC provides a return path for responses and for a BYE sent by the other side."));
          }
        }
      }
    }

    for (const d of dialogs.values()) {
      // A timed session should not report NAT or routing warnings when no timer
      // was ever negotiated.
      if (!d.windowsRaw.length)
        d.report.findings = d.report.findings.filter((f) => f.code !== "NO_RECORD_ROUTE");
    }
  }

  const findings = calls.flatMap((c) => [...c.findings, ...c.dialogs.flatMap((d) => d.findings)]);
  const verdict = findings.some((f) => f.severity === "FAIL") ? "FAIL"
    : findings.some((f) => f.severity === "WARN") || trace.warnings.length ? "WARN" : "PASS";
  return { verdict, messages: trace.messages, calls, warnings: trace.warnings };
}
