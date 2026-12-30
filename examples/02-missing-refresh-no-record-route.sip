# Synthetic SIP trace for sip-session-timer-doctor
[+0s]
INVITE sip:bob@example.invalid SIP/2.0
Via: SIP/2.0/UDP 198.51.100.5:5060;branch=z9hG4bK-proxy-02-missing-refresh-no-record-route-caller-INVITE-1
Via: SIP/2.0/UDP 192.0.2.10:5060;branch=z9hG4bK-02-missing-refresh-no-record-route-caller-INVITE-1
Max-Forwards: 69
From: <sip:alice@example.invalid>;tag=alice1
To: <sip:bob@example.invalid>
Call-ID: 02-missing-refresh-no-record-route@example.invalid
CSeq: 1 INVITE
Contact: <sip:alice@192.0.2.10:5060>
Supported: timer, replaces
Allow: INVITE, ACK, CANCEL, BYE, UPDATE
Session-Expires: 1800
Min-SE: 90
Content-Length: 0


[+0s]
SIP/2.0 200 OK
Via: SIP/2.0/UDP 198.51.100.5:5060;branch=z9hG4bK-proxy-02-missing-refresh-no-record-route-caller-INVITE-1
Via: SIP/2.0/UDP 192.0.2.10:5060;branch=z9hG4bK-02-missing-refresh-no-record-route-caller-INVITE-1
From: <sip:alice@example.invalid>;tag=alice1
To: <sip:bob@example.invalid>;tag=bob1
Call-ID: 02-missing-refresh-no-record-route@example.invalid
CSeq: 1 INVITE
Contact: <sip:bob@10.0.0.20:5060>
Supported: timer, replaces
Allow: INVITE, ACK, CANCEL, BYE, UPDATE
Session-Expires: 1800;refresher=uac
Require: timer
Content-Length: 0


[+1s]
ACK sip:bob@10.0.0.20:5060 SIP/2.0
Via: SIP/2.0/UDP 192.0.2.10:5060;branch=z9hG4bK-02-missing-refresh-no-record-route-caller-ACK-1
Max-Forwards: 69
From: <sip:alice@example.invalid>;tag=alice1
To: <sip:bob@example.invalid>;tag=bob1
Call-ID: 02-missing-refresh-no-record-route@example.invalid
CSeq: 1 ACK
Content-Length: 0


[+900s]
UPDATE sip:bob@10.0.0.20:5060 SIP/2.0
Via: SIP/2.0/UDP 192.0.2.10:5060;branch=z9hG4bK-02-missing-refresh-no-record-route-caller-UPDATE-2
Max-Forwards: 69
From: <sip:alice@example.invalid>;tag=alice1
To: <sip:bob@example.invalid>;tag=bob1
Call-ID: 02-missing-refresh-no-record-route@example.invalid
CSeq: 2 UPDATE
Contact: <sip:alice@192.0.2.10:5060>
Supported: timer, replaces
Allow: INVITE, ACK, CANCEL, BYE, UPDATE
Session-Expires: 1800;refresher=uac
Min-SE: 90
Content-Length: 0


[+1768s]
BYE sip:alice@192.0.2.10:5060 SIP/2.0
Via: SIP/2.0/UDP 203.0.113.20:5060;branch=z9hG4bK-02-missing-refresh-no-record-route-callee-BYE-101
Max-Forwards: 69
From: <sip:bob@example.invalid>;tag=bob1
To: <sip:alice@example.invalid>;tag=alice1
Call-ID: 02-missing-refresh-no-record-route@example.invalid
CSeq: 101 BYE
Content-Length: 0

