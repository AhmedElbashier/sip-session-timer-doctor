# Regenerates the synthetic example traces. All addresses are examples.
from pathlib import Path

root = Path(__file__).resolve().parent.parent
RR = "<sip:proxy.example.invalid;lr>"

class Call:
    def __init__(self, name, route=True, private=None):
        self.name, self.route, self.private = name, route, private
        self.lines = []
        self.seq = {"caller": 0, "callee": 100}

    def contact(self, p):
        if p == "caller":
            return "<sip:alice@192.168.1.20:5060>" if self.private == "caller" else "<sip:alice@192.0.2.10:5060>"
        return "<sip:bob@10.0.0.20:5060>" if self.private == "callee" else "<sip:bob@203.0.113.20:5060>"

    def request(self, method, t, sender="caller", se=None, minse=None, initial=False, tag="bob1"):
        self.seq[sender] += 1
        return self.send(method, self.seq[sender], t, sender, se, minse, initial, tag)

    def send(self, method, n, t, sender="caller", se=None, minse=None, initial=False, tag="bob1"):
        ua = "<sip:alice@example.invalid>;tag=alice1"
        ub = "<sip:bob@example.invalid>" + ("" if initial else ";tag=" + tag)
        if initial:
            dest = "sip:bob@example.invalid"
        elif sender == "caller":
            dest = "sip:bob@10.0.0.20:5060" if self.private == "callee" else "sip:bob@203.0.113.20:5060"
        else:
            dest = "sip:alice@192.168.1.20:5060" if self.private == "caller" else "sip:alice@192.0.2.10:5060"
        host = "192.0.2.10" if sender == "caller" else "203.0.113.20"
        suffix = f"{self.name}-{sender}-{method}-{n}"
        hs = []
        # Captured on the path toward the recipient, after the initial proxy.
        if initial or self.route:
            hs.append(f"Via: SIP/2.0/UDP 198.51.100.5:5060;branch=z9hG4bK-proxy-{suffix}")
        hs += [f"Via: SIP/2.0/UDP {host}:5060;{ 'branch=z9hG4bK-' + suffix }", "Max-Forwards: 69"]
        if self.route:
            hs.append(("Record-Route: " if initial else "Route: ") + RR)
        hs += ["From: " + (ua if sender == "caller" else ub),
               "To: " + (ub if sender == "caller" else ua),
               f"Call-ID: {self.name}@example.invalid",
               f"CSeq: {n} {method}"]
        if method in ("INVITE", "UPDATE"):
            hs.append("Contact: " + self.contact(sender))
            hs.append("Supported: timer, replaces")
            hs.append("Allow: INVITE, ACK, CANCEL, BYE, UPDATE")
        if se is not None: hs.append("Session-Expires: " + str(se))
        if minse is not None: hs.append("Min-SE: " + str(minse))
        hs.append("Content-Length: 0")
        self.emit(t, [f"{method} {dest} SIP/2.0"] + hs)
        return {"method": method, "n": n, "sender": sender, "headers": hs}

    def response(self, tx, status, t, se=None, minse=None, tag="bob1"):
        hs = [h for h in tx["headers"] if h.startswith(("Via:", "From:", "To:", "Call-ID:", "CSeq:"))]
        if tx["sender"] == "caller":
            hs = [h + ";tag=" + tag if h.startswith("To:") and ";tag=" not in h else h for h in hs]
        if 200 <= status < 300 and tx["method"] in ("INVITE", "UPDATE"):
            if self.route: hs.append("Record-Route: " + RR)
            peer = "callee" if tx["sender"] == "caller" else "caller"
            hs += ["Contact: " + self.contact(peer), "Supported: timer, replaces", "Allow: INVITE, ACK, CANCEL, BYE, UPDATE"]
        if se is not None:
            hs += ["Session-Expires: " + str(se), "Require: timer"]
        if minse is not None: hs.append("Min-SE: " + str(minse))
        hs.append("Content-Length: 0")
        reasons = {200: "OK", 408: "Request Timeout", 422: "Session Interval Too Small", 481: "Call/Transaction Does Not Exist"}
        self.emit(t, [f"SIP/2.0 {status} {reasons[status]}"] + hs)

    def emit(self, t, lines):
        self.lines += [f"[+{t}s]", *lines, "", ""]

    def ack(self, tx, t):
        self.send("ACK", tx["n"], t, tx["sender"])

    def answer(self, se="1800", agreed="1800;refresher=uac"):
        tx = self.request("INVITE", 0, se=se, minse=90, initial=True)
        self.response(tx, 200, 0, se=agreed)
        self.ack(tx, 1)
        return tx

    def bye(self, t, sender="callee"):
        self.request("BYE", t, sender=sender)

    def save(self, end=None):
        lines = ["# Synthetic SIP trace for sip-session-timer-doctor", *self.lines]
        if end is not None: lines += [f"# end: +{end}s", ""]
        (root / "examples" / (self.name + ".sip")).write_text("\n".join(lines))

c = Call("01-healthy-refreshes")
c.answer()
for t in (900, 1800):
    tx = c.request("UPDATE", t, se="1800;refresher=uac", minse=90)
    c.response(tx, 200, t, se="1800;refresher=uac")
c.bye(2000, "caller")
c.save()

c = Call("02-missing-refresh-no-record-route", route=False, private="callee")
c.answer()
c.request("UPDATE", 900, se="1800;refresher=uac", minse=90)
c.bye(1768, "callee")
c.save()

c = Call("03-422-recovered")
tx = c.request("INVITE", 0, se=600, initial=True)
c.response(tx, 422, 1, minse=1800, tag="reject1")
tx = c.request("INVITE", 2, se=1800, minse=1800, initial=True)
c.response(tx, 200, 4, se="1800;refresher=uas")
c.ack(tx, 5)
tx = c.request("UPDATE", 904, sender="callee", se="1800;refresher=uac", minse=1800)
c.response(tx, 200, 904, se="1800;refresher=uac")
c.bye(1200, "caller")
c.save()

c = Call("04-422-loop")
for n, t in enumerate((0, 2, 4)):
    tx = c.request("INVITE", t, se=900, initial=True)
    c.response(tx, 422, t + 1, minse=1800, tag=f"reject{n}")
c.save()

c = Call("05-refresh-never-sent")
c.answer(se=900, agreed="900;refresher=uas")
c.save(end=900)

c = Call("06-timer-disabled")
c.answer(se=900, agreed="900;refresher=uac")
tx = c.request("INVITE", 450, se="900;refresher=uac")
c.response(tx, 200, 450, se=None)
c.ack(tx, 451)
c.bye(1500, "caller")
c.save()
