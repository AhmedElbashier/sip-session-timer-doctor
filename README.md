# sip-session-timer-doctor

A long SIP call ends at nearly the same time every time. This TypeScript CLI reads a text SIP trace and calculates the session timers negotiated under [RFC 4028](https://www.rfc-editor.org/rfc/rfc4028.html): who must refresh the session, when the refresh is due, when the non-refreshing side should send BYE, and when the session expires.

![SIP session timer timeline with successful and missing refreshes](docs/session-timer-timeline.png)

## Quick start

Requires Node.js 22.18 or later. No runtime dependencies.

```bash
npm ci
npm run build
node dist/cli.js examples/01-healthy-refreshes.sip
node dist/cli.js examples/02-missing-refresh-no-record-route.sip
cat examples/05-refresh-never-sent.sip | node dist/cli.js --json
```

```text
sip-session-timer-doctor [trace.sip|-] [--json] [--until SEC] [--color|--no-color]
```

Exit codes: `0` for PASS or WARN, `1` for at least one FAIL finding, `64` for a usage or input error.

## Example output

```text
Call-ID: 02-missing-refresh-no-record-route@example.invalid
  Time       Message                     Timer headers
  +0s        INVITE (1)                  Session-Expires=1800  Min-SE=90  Supported:timer
  +0s        200 (1 INVITE)              Session-Expires=1800;refresher=uac  Supported:timer  Require:timer
  +1s        ACK (1)
  +900s      UPDATE (2)                  Session-Expires=1800;refresher=uac  Min-SE=90  Supported:timer
  +1768s     BYE (101)
  Dialog bob1
    From +0s: 1800s, refresher=uac -> caller
      refresh due +900s | expiry BYE +1768s | expires +1800s
    Ended at +1768s
  Findings:
    FAIL REFRESH_NOT_COMPLETED: Session expected a refresh from caller at +900s. A refresh was attempted, but no
      successful refresh response was captured. BYE by callee at +1768s, at or after the recommended expiry BYE
      time +1768s.
    WARN NO_RECORD_ROUTE: The initial request passed through a proxy (multiple Via headers), but the successful
      response has no Record-Route. Mid-dialog requests may bypass that proxy.
    WARN PRIVATE_CONTACT: The callee Contact uses private address 10.0.0.20; refresher is the caller. The
      refresher sends to this Contact through its route set, so verify that the proxy or SBC forwards refresh
      requests through NAT.

Verdict: FAIL
```

![Terminal output for the missing-refresh example](docs/terminal-output.png)

## Input format

Use text messages copied from a SIP log or a text export from a capture tool such as sngrep. Binary pcap files and sngrep's binary format are not supported. Each message needs a timestamp on the preceding metadata line or immediately before its start line:

```text
[2026-12-30T10:00:00+04:00] UDP 192.0.2.10:5060 -> 198.51.100.5:5060
INVITE sip:bob@example.invalid SIP/2.0
From: <sip:alice@example.invalid>;tag=alice1
To: <sip:bob@example.invalid>
Call-ID: example@example.invalid
CSeq: 1 INVITE
Supported: timer
Session-Expires: 1800
Min-SE: 90
Content-Length: 0
```

Supported timestamps:

- Relative seconds: `[+900s]`
- ISO date and time: `2026-12-30T10:00:00.000+04:00`. A date and time without a zone is treated as UTC.
- Clock time: `[10:00:00.123]`, including crossings over midnight.

Use one timestamp format per trace. Metadata lines can start with the timestamp or with `# time:`. Add `# end: +1900s` after the last message, or pass `--until 1900`, to say the capture continued after the last SIP message. `--until` never shortens the captured interval and is measured from the first timestamp of each call.

The parser also supports CRLF, folded headers, case-insensitive header names and compact forms, including `x` for `Session-Expires` and `k` for `Supported`.

## How the timer is calculated

```typescript
export function deadlines(start: number, seconds: number) {
  return {
    refreshDue: start + seconds / 2,
    byeDue: start + seconds - Math.min(32, seconds / 3),
    expires: start + seconds,
  };
}
```

All values are measured from the successful 2xx response to an INVITE or UPDATE. Only a successful response extends the session. The half-interval refresh and the early BYE are recommendations in RFC 4028; implementations can send at other times.

`refresher=uac` means the sender of that particular request. `refresher=uas` means its recipient. The CLI translates these values into the original caller and callee.

## Findings

| Code | Meaning |
| --- | --- |
| `MISSING_REFRESH` | The capture or call reached the recommended expiry BYE time without a captured refresh. |
| `REFRESH_NOT_COMPLETED` | A refresh was sent, but no successful response was captured before that time. |
| `REFRESH_OVERDUE` | The recommended refresh time passed; the expiry BYE time has not. |
| `REFRESH_FAILED`, `LATE_REFRESH` | A refresh failed or occurred after expiration. |
| `INVALID_422_RETRY`, `422_LOOP`, `422_WITHOUT_MIN_SE` | Problems negotiating an interval after 422 Session Interval Too Small. |
| `NO_RECORD_ROUTE`, `RECORD_ROUTE_LOST`, `REFRESH_ROUTE_MISSING` | Routing may not keep the proxy on the mid-dialog path. |
| `PRIVATE_CONTACT` | A participant advertises a private Contact address in a timed session. |
| `MISSING_REFRESHER`, `MISSING_REQUIRE_TIMER`, `INVALID_SESSION_EXPIRES` | Negotiation headers are missing or invalid. |
| `CAPTURE_INCOMPLETE`, `MISSING_TIMESTAMP` | The available capture limits what can be concluded. |

`--json` returns all findings and timer windows.

## Examples

All examples are synthetic.

| File | Scenario | Verdict |
| --- | --- | --- |
| `examples/01-healthy-refreshes.sip` | Two successful UPDATE refreshes, then a normal BYE | PASS |
| `examples/02-missing-refresh-no-record-route.sip` | UPDATE without a response, no Record-Route, private callee Contact | FAIL |
| `examples/03-422-recovered.sip` | 422 followed by a corrected retry; callee performs refreshes | PASS |
| `examples/04-422-loop.sip` | Caller repeats an interval rejected with 422 | FAIL |
| `examples/05-refresh-never-sent.sip` | No refresh is sent during a 900-second interval | FAIL |
| `examples/06-timer-disabled.sip` | A successful refresh response without Session-Expires turns the timer off | PASS |

## Limitations

The CLI only sees the messages in the supplied capture. A missing message can mean the capture itself is incomplete. Absent Record-Route is normal for direct calls, and Asterisk or FreeSWITCH acting as a B2BUA create separate dialogs on each leg. A trace with copies captured at several hops is supported on a best-effort basis; prefer one capture point. If a 2xx contains no Session-Expires, the CLI reports that no timer was negotiated, even though RFC 4028 section 7.2 allows a UAC to refresh locally in some cases.

## Development

```bash
npm run typecheck
npm test
python3 scripts/generate_examples.py
python3 scripts/render_diagram.py
bash scripts/render_terminal_capture.sh
```

The rendering scripts require Python 3 and Pillow, plus the DejaVu fonts.

## License

MIT
