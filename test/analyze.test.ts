import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { parseTrace, parseTimer, splitList } from "../src/parse.ts";
import { analyze, deadlines, privateHost, type Report } from "../src/analyze.ts";

const sample = (n: number) => {
  const names = ["01-healthy-refreshes", "02-missing-refresh-no-record-route", "03-422-recovered", "04-422-loop", "05-refresh-never-sent", "06-timer-disabled"];
  return readFileSync(new URL("../examples/" + names[n - 1] + ".sip", import.meta.url), "utf8");
};
const findings = (r: Report) => [...r.calls.flatMap(c => [...c.findings, ...c.dialogs.flatMap(d => d.findings)])];
const codes = (r: Report) => findings(r).map(f => f.code);
const dialog = (r: Report) => r.calls[0]!.dialogs[0]!;

function msg(t: number | string | null, start: string, headers: string[] = [], cseq = "", reverse = false): string {
  const response = start.startsWith("SIP/");
  return [
    ...(t === null ? [] : [typeof t === "number" ? "[+" + t + "s]" : "[" + t + "]"]),
    start,
    ...(reverse
      ? ["From: <sip:bob@example.invalid>;tag=b", "To: <sip:alice@example.invalid>;tag=a"]
      : ["From: <sip:alice@example.invalid>;tag=a", "To: <sip:bob@example.invalid>" + (response || !cseq.startsWith("1 ") ? ";tag=b" : "")]),
    "Call-ID: test@example.invalid",
    "CSeq: " + cseq,
    ...headers,
    "Content-Length: 0", "", ""
  ].join("\n");
}
const invite = (t: number | string | null = 0, extra: string[] = []) =>
  msg(t, "INVITE sip:bob@example.invalid SIP/2.0", ["Supported: timer", "Session-Expires: 1800", "Record-Route: <sip:proxy.example.invalid;lr>", ...extra], "1 INVITE");
const answer = (t: number | string | null = 0, se: string | null = "1800;refresher=uac", tag = "b") =>
  msg(t, "SIP/2.0 200 OK", ["Record-Route: <sip:proxy.example.invalid;lr>", ...(se === null ? [] : ["Session-Expires: " + se, "Require: timer"])], "1 INVITE").replace("tag=b", "tag=" + tag);

test("deadlines for the recommended 30-minute interval", () => {
  assert.deepEqual(deadlines(0, 1800), { refreshDue: 900, byeDue: 1768, expires: 1800 });
});
test("short intervals use one third as the BYE margin", () => {
  assert.deepEqual(deadlines(10, 90), { refreshDue: 55, byeDue: 70, expires: 100 });
  assert.equal(deadlines(0, 96).byeDue, 64);
});
test("parses Session-Expires parameters", () => {
  assert.equal(parseTimer("900 ; refresher=UAS").refresher, "uas");
  assert.equal(parseTimer("900").refresher, null);
  assert.equal(parseTimer("abc").valid, false);
  assert.equal(parseTimer("900;refresher=both").valid, false);
});
test("handles compact headers, folded lines, CRLF and ANSI", () => {
  const input = "\x1b[32m[+0s]\x1b[0m\r\nINVITE sip:bob@example.invalid SIP/2.0\r\ni: abc\r\nf: <sip:a@example.invalid>;tag=a\r\nt: <sip:b@example.invalid>\r\nCSeq: 1 INVITE\r\nx: 1800;\r\n refresher=uac\r\nk: replaces, timer\r\nRequire: timer\r\nProxy-Require: timer\r\nMin-SE: 90\r\n";
  const m = parseTrace(input).messages[0]!;
  assert.equal(m.callId, "abc");
  assert.equal(m.sessionExpires?.refresher, "uac");
  assert.equal(m.minSe, 90);
  assert.ok(m.supportedTimer && m.requireTimer && m.proxyRequireTimer);
});
test("does not match option tags by substring", () => {
  const r = parseTrace(invite().replace("Supported: timer", "Supported: timers, replaces"));
  assert.equal(r.messages[0]!.supportedTimer, false);
});
test("splits comma lists outside quoted names and URIs", () => {
  assert.deepEqual(splitList(['"A, B" <sip:a@example.invalid;x=1,2>, <sip:b@example.invalid>']),
    ['"A, B" <sip:a@example.invalid;x=1,2>', '<sip:b@example.invalid>']);
});
test("accepts ISO timestamps with different offsets", () => {
  const r = analyze(invite("2026-12-30T10:00:00+04:00") + answer("2026-12-30T06:00:02Z"), { until: 2000 });
  assert.equal(dialog(r).windows[0]!.start, 2);
  assert.equal(dialog(r).windows[0]!.expires, 1802);
});
test("accepts inline timestamps", () => {
  const inline = (invite() + answer(2)).replace(/\[\+(\d+)s\]\n/g, "[+$1s] ");
  const r = analyze(inline);
  assert.equal(r.messages.length, 2);
  assert.equal(dialog(r).windows[0]!.start, 2);
});
test("handles clock timestamps across midnight", () => {
  const r = analyze(invite("23:50:00") + answer("23:50:00") + "\n# end: 00:20:00\n");
  assert.ok(codes(r).includes("MISSING_REFRESH"));
});
test("healthy refreshes reset the timer", () => {
  const r = analyze(sample(1));
  assert.equal(r.verdict, "PASS");
  assert.deepEqual(dialog(r).windows.map(w => w.expires), [1800, 2700, 3600]);
});
test("unanswered refresh and missing Record-Route are flagged", () => {
  const r = analyze(sample(2));
  assert.equal(r.verdict, "FAIL");
  for (const c of ["REFRESH_NOT_COMPLETED", "NO_RECORD_ROUTE", "PRIVATE_CONTACT"]) assert.ok(codes(r).includes(c), c);
});
test("refresher is relative to each transaction", () => {
  const r = analyze(sample(3));
  assert.equal(r.verdict, "PASS");
  assert.deepEqual(dialog(r).windows.map(w => [w.refresherParam, w.refresher]), [["uas", "callee"], ["uac", "callee"]]);
});
test("repeated unchanged retries after 422 are flagged", () => {
  const r = analyze(sample(4));
  assert.equal(r.verdict, "FAIL");
  assert.equal(codes(r).filter(c => c === "INVALID_422_RETRY").length, 2);
  assert.ok(codes(r).includes("422_LOOP"));
  assert.equal(r.calls[0]!.dialogs.length, 0);
});
test("422 without Min-SE is flagged", () => {
  const r = analyze(sample(4).replace(/Min-SE: 1800\n/g, ""));
  assert.ok(codes(r).includes("422_WITHOUT_MIN_SE"));
});
test("capture end marker reveals a refresh that never happened", () => {
  const r = analyze(sample(5));
  assert.ok(codes(r).includes("MISSING_REFRESH"));
  assert.equal(dialog(r).windows[0]!.byeDue, 868);
});
test("2xx without Session-Expires disables the negotiated timer", () => {
  const r = analyze(sample(6));
  assert.equal(r.verdict, "PASS");
  assert.equal(dialog(r).timerActive, false);
  assert.ok(codes(r).includes("NO_SESSION_TIMER"));
});
test("short capture is incomplete rather than failed", () => {
  const r = analyze(invite() + answer());
  assert.equal(r.verdict, "PASS");
  assert.ok(codes(r).includes("CAPTURE_INCOMPLETE"));
});
test("overdue refresh before expiry is a warning", () => {
  const r = analyze(invite() + answer(), { until: 1000 });
  assert.equal(r.verdict, "WARN");
  assert.ok(codes(r).includes("REFRESH_OVERDUE"));
});
test("early BYE ends the call normally", () => {
  const r = analyze(invite() + answer() + msg(100, "BYE sip:bob@example.invalid SIP/2.0", ["Route: <sip:proxy.example.invalid>"], "2 BYE"), { until: 3000 });
  assert.equal(r.verdict, "PASS");
  assert.ok(codes(r).includes("NORMAL_BYE"));
});
test("408 response to a refresh is a failure", () => {
  const route = ["Route: <sip:proxy.example.invalid;lr>"];
  const r = analyze(invite() + answer() +
    msg(900, "UPDATE sip:bob@example.invalid SIP/2.0", route, "2 UPDATE") +
    msg(932, "SIP/2.0 408 Request Timeout", [], "2 UPDATE") +
    msg(933, "BYE sip:bob@example.invalid SIP/2.0", route, "3 BYE"));
  assert.ok(codes(r).includes("REFRESH_FAILED"));
  assert.equal(r.verdict, "FAIL");
});
test("duplicate 2xx retransmissions do not extend the timer", () => {
  const r = analyze(invite() + answer() + answer(1));
  assert.equal(dialog(r).windows.length, 1);
});
test("forked dialogs keep independent timers", () => {
  const r = analyze(invite() + answer(0) + answer(1, "900;refresher=uas", "fork2"), { until: 1000 });
  assert.equal(r.calls[0]!.dialogs.length, 2);
  assert.deepEqual(r.calls[0]!.dialogs.map(d => d.windows[0]!.seconds), [1800, 900]);
  assert.equal(r.calls[0]!.dialogs[1]!.findings.some(f => f.code === "MISSING_REFRESH"), true);
});
test("separate Call-IDs are analyzed separately", () => {
  const r = analyze(sample(1) + "\n" + sample(5));
  assert.equal(r.calls.length, 2);
});
test("flags inconsistent negotiation headers", () => {
  const r = analyze(invite(0).replace("Record-Route: <sip:proxy.example.invalid;lr>", "Record-Route: <sip:other.example.invalid>") +
    answer(0, "2400"));
  assert.ok(codes(r).includes("INTERVAL_INCREASED"));
  assert.ok(codes(r).includes("RECORD_ROUTE_LOST"));
  assert.ok(codes(r).includes("MISSING_REFRESHER"));
});
test("flags values below 90 and missing Supported", () => {
  const r = analyze(invite().replace("Session-Expires: 1800", "Session-Expires: 60\nMin-SE: 70\nRequire: timer").replace("Supported: timer\n", ""));
  for (const c of ["BELOW_ABSOLUTE_MINIMUM", "INVALID_MIN_SE", "REQUIRE_WITHOUT_SUPPORTED"]) assert.ok(codes(r).includes(c), c);
});
test("flags a refresh that omits the recorded route", () => {
  const r = analyze(sample(1).replace(/^Route: .*\n/gm, ""));
  assert.ok(codes(r).includes("REFRESH_ROUTE_MISSING"));
});
test("missing timestamps are reported", () => {
  const r = analyze(invite(null) + answer(null));
  assert.ok(codes(r).includes("MISSING_TIMESTAMP"));
});
test("mixed timestamp formats produce a warning", () => {
  const r = analyze(invite() + answer("10:00:00"));
  assert.ok(r.warnings.length > 0);
});
test("classifies private and documentation addresses", () => {
  for (const h of ["10.0.0.1", "172.16.0.1", "192.168.0.1", "100.64.0.1", "fd00::1"]) assert.ok(privateHost(h), h);
  for (const h of ["192.0.2.1", "198.51.100.1", "203.0.113.1", "2001:db8::1"]) assert.equal(privateHost(h), false, h);
});
test("CLI supports stdin, JSON and exit codes", () => {
  const cli = new URL("../dist/cli.js", import.meta.url).pathname;
  const run = (args: string[], input?: string) => spawnSync(process.execPath, [cli, ...args], { input, encoding: "utf8" });
  const ok = run(["--json"], sample(1));
  assert.equal(ok.status, 0);
  assert.equal(JSON.parse(ok.stdout).verdict, "PASS");
  assert.equal(run(["-"], sample(2)).status, 1);
  assert.equal(run(["--until", "0"], invite() + answer()).status, 0);
  assert.equal(run(["--until", "bad"], sample(1)).status, 64);
  assert.equal(run(["--unknown"], sample(1)).status, 64);
  assert.equal(run([], "nothing").status, 64);
});
