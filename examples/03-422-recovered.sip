# Synthetic SIP trace for sip-session-timer-doctor
[+0s]
INVITE sip:bob@example.invalid SIP/2.0
Via: SIP/2.0/UDP 198.51.100.5:5060;branch=z9hG4bK-proxy-03-422-recovered-caller-INVITE-1
Via: SIP/2.0/UDP 192.0.2.10:5060;branch=z9hG4bK-03-422-recovered-caller-INVITE-1
Max-Forwards: 69
Record-Route: <sip:proxy.example.invalid;lr>
From: <sip:alice@example.invalid>;tag=alice1
To: <sip:bob@example.invalid>
Call-ID: 03-422-recovered@example.invalid
CSeq: 1 INVITE
Contact: <sip:alice@192.0.2.10:5060>
Supported: timer, replaces
Allow: INVITE, ACK, CANCEL, BYE, UPDATE
Session-Expires: 600
Content-Length: 0


[+1s]
SIP/2.0 422 Session Interval Too Small
Via: SIP/2.0/UDP 198.51.100.5:5060;branch=z9hG4bK-proxy-03-422-recovered-caller-INVITE-1
Via: SIP/2.0/UDP 192.0.2.10:5060;branch=z9hG4bK-03-422-recovered-caller-INVITE-1
From: <sip:alice@example.invalid>;tag=alice1
To: <sip:bob@example.invalid>;tag=reject1
Call-ID: 03-422-recovered@example.invalid
CSeq: 1 INVITE
Min-SE: 1800
Content-Length: 0


[+2s]
INVITE sip:bob@example.invalid SIP/2.0
Via: SIP/2.0/UDP 198.51.100.5:5060;branch=z9hG4bK-proxy-03-422-recovered-caller-INVITE-2
Via: SIP/2.0/UDP 192.0.2.10:5060;branch=z9hG4bK-03-422-recovered-caller-INVITE-2
Max-Forwards: 69
Record-Route: <sip:proxy.example.invalid;lr>
From: <sip:alice@example.invalid>;tag=alice1
To: <sip:bob@example.invalid>
Call-ID: 03-422-recovered@example.invalid
CSeq: 2 INVITE
Contact: <sip:alice@192.0.2.10:5060>
Supported: timer, replaces
Allow: INVITE, ACK, CANCEL, BYE, UPDATE
Session-Expires: 1800
Min-SE: 1800
Content-Length: 0


[+4s]
SIP/2.0 200 OK
Via: SIP/2.0/UDP 198.51.100.5:5060;branch=z9hG4bK-proxy-03-422-recovered-caller-INVITE-2
Via: SIP/2.0/UDP 192.0.2.10:5060;branch=z9hG4bK-03-422-recovered-caller-INVITE-2
From: <sip:alice@example.invalid>;tag=alice1
To: <sip:bob@example.invalid>;tag=bob1
Call-ID: 03-422-recovered@example.invalid
CSeq: 2 INVITE
Record-Route: <sip:proxy.example.invalid;lr>
Contact: <sip:bob@203.0.113.20:5060>
Supported: timer, replaces
Allow: INVITE, ACK, CANCEL, BYE, UPDATE
Session-Expires: 1800;refresher=uas
Require: timer
Content-Length: 0


[+5s]
ACK sip:bob@203.0.113.20:5060 SIP/2.0
Via: SIP/2.0/UDP 198.51.100.5:5060;branch=z9hG4bK-proxy-03-422-recovered-caller-ACK-2
Via: SIP/2.0/UDP 192.0.2.10:5060;branch=z9hG4bK-03-422-recovered-caller-ACK-2
Max-Forwards: 69
Route: <sip:proxy.example.invalid;lr>
From: <sip:alice@example.invalid>;tag=alice1
To: <sip:bob@example.invalid>;tag=bob1
Call-ID: 03-422-recovered@example.invalid
CSeq: 2 ACK
Content-Length: 0


[+904s]
UPDATE sip:alice@192.0.2.10:5060 SIP/2.0
Via: SIP/2.0/UDP 198.51.100.5:5060;branch=z9hG4bK-proxy-03-422-recovered-callee-UPDATE-101
Via: SIP/2.0/UDP 203.0.113.20:5060;branch=z9hG4bK-03-422-recovered-callee-UPDATE-101
Max-Forwards: 69
Route: <sip:proxy.example.invalid;lr>
From: <sip:bob@example.invalid>;tag=bob1
To: <sip:alice@example.invalid>;tag=alice1
Call-ID: 03-422-recovered@example.invalid
CSeq: 101 UPDATE
Contact: <sip:bob@203.0.113.20:5060>
Supported: timer, replaces
Allow: INVITE, ACK, CANCEL, BYE, UPDATE
Session-Expires: 1800;refresher=uac
Min-SE: 1800
Content-Length: 0


[+904s]
SIP/2.0 200 OK
Via: SIP/2.0/UDP 198.51.100.5:5060;branch=z9hG4bK-proxy-03-422-recovered-callee-UPDATE-101
Via: SIP/2.0/UDP 203.0.113.20:5060;branch=z9hG4bK-03-422-recovered-callee-UPDATE-101
From: <sip:bob@example.invalid>;tag=bob1
To: <sip:alice@example.invalid>;tag=alice1
Call-ID: 03-422-recovered@example.invalid
CSeq: 101 UPDATE
Record-Route: <sip:proxy.example.invalid;lr>
Contact: <sip:alice@192.0.2.10:5060>
Supported: timer, replaces
Allow: INVITE, ACK, CANCEL, BYE, UPDATE
Session-Expires: 1800;refresher=uac
Require: timer
Content-Length: 0


[+1200s]
BYE sip:bob@203.0.113.20:5060 SIP/2.0
Via: SIP/2.0/UDP 198.51.100.5:5060;branch=z9hG4bK-proxy-03-422-recovered-caller-BYE-3
Via: SIP/2.0/UDP 192.0.2.10:5060;branch=z9hG4bK-03-422-recovered-caller-BYE-3
Max-Forwards: 69
Route: <sip:proxy.example.invalid;lr>
From: <sip:alice@example.invalid>;tag=alice1
To: <sip:bob@example.invalid>;tag=bob1
Call-ID: 03-422-recovered@example.invalid
CSeq: 3 BYE
Content-Length: 0

