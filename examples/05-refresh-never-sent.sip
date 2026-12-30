# Synthetic SIP trace for sip-session-timer-doctor
[+0s]
INVITE sip:bob@example.invalid SIP/2.0
Via: SIP/2.0/UDP 198.51.100.5:5060;branch=z9hG4bK-proxy-05-refresh-never-sent-caller-INVITE-1
Via: SIP/2.0/UDP 192.0.2.10:5060;branch=z9hG4bK-05-refresh-never-sent-caller-INVITE-1
Max-Forwards: 69
Record-Route: <sip:proxy.example.invalid;lr>
From: <sip:alice@example.invalid>;tag=alice1
To: <sip:bob@example.invalid>
Call-ID: 05-refresh-never-sent@example.invalid
CSeq: 1 INVITE
Contact: <sip:alice@192.0.2.10:5060>
Supported: timer, replaces
Allow: INVITE, ACK, CANCEL, BYE, UPDATE
Session-Expires: 900
Min-SE: 90
Content-Length: 0


[+0s]
SIP/2.0 200 OK
Via: SIP/2.0/UDP 198.51.100.5:5060;branch=z9hG4bK-proxy-05-refresh-never-sent-caller-INVITE-1
Via: SIP/2.0/UDP 192.0.2.10:5060;branch=z9hG4bK-05-refresh-never-sent-caller-INVITE-1
From: <sip:alice@example.invalid>;tag=alice1
To: <sip:bob@example.invalid>;tag=bob1
Call-ID: 05-refresh-never-sent@example.invalid
CSeq: 1 INVITE
Record-Route: <sip:proxy.example.invalid;lr>
Contact: <sip:bob@203.0.113.20:5060>
Supported: timer, replaces
Allow: INVITE, ACK, CANCEL, BYE, UPDATE
Session-Expires: 900;refresher=uas
Require: timer
Content-Length: 0


[+1s]
ACK sip:bob@203.0.113.20:5060 SIP/2.0
Via: SIP/2.0/UDP 198.51.100.5:5060;branch=z9hG4bK-proxy-05-refresh-never-sent-caller-ACK-1
Via: SIP/2.0/UDP 192.0.2.10:5060;branch=z9hG4bK-05-refresh-never-sent-caller-ACK-1
Max-Forwards: 69
Route: <sip:proxy.example.invalid;lr>
From: <sip:alice@example.invalid>;tag=alice1
To: <sip:bob@example.invalid>;tag=bob1
Call-ID: 05-refresh-never-sent@example.invalid
CSeq: 1 ACK
Content-Length: 0


# end: +900s
