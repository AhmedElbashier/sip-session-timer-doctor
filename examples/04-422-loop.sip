# Synthetic SIP trace for sip-session-timer-doctor
[+0s]
INVITE sip:bob@example.invalid SIP/2.0
Via: SIP/2.0/UDP 198.51.100.5:5060;branch=z9hG4bK-proxy-04-422-loop-caller-INVITE-1
Via: SIP/2.0/UDP 192.0.2.10:5060;branch=z9hG4bK-04-422-loop-caller-INVITE-1
Max-Forwards: 69
Record-Route: <sip:proxy.example.invalid;lr>
From: <sip:alice@example.invalid>;tag=alice1
To: <sip:bob@example.invalid>
Call-ID: 04-422-loop@example.invalid
CSeq: 1 INVITE
Contact: <sip:alice@192.0.2.10:5060>
Supported: timer, replaces
Allow: INVITE, ACK, CANCEL, BYE, UPDATE
Session-Expires: 900
Content-Length: 0


[+1s]
SIP/2.0 422 Session Interval Too Small
Via: SIP/2.0/UDP 198.51.100.5:5060;branch=z9hG4bK-proxy-04-422-loop-caller-INVITE-1
Via: SIP/2.0/UDP 192.0.2.10:5060;branch=z9hG4bK-04-422-loop-caller-INVITE-1
From: <sip:alice@example.invalid>;tag=alice1
To: <sip:bob@example.invalid>;tag=reject0
Call-ID: 04-422-loop@example.invalid
CSeq: 1 INVITE
Min-SE: 1800
Content-Length: 0


[+2s]
INVITE sip:bob@example.invalid SIP/2.0
Via: SIP/2.0/UDP 198.51.100.5:5060;branch=z9hG4bK-proxy-04-422-loop-caller-INVITE-2
Via: SIP/2.0/UDP 192.0.2.10:5060;branch=z9hG4bK-04-422-loop-caller-INVITE-2
Max-Forwards: 69
Record-Route: <sip:proxy.example.invalid;lr>
From: <sip:alice@example.invalid>;tag=alice1
To: <sip:bob@example.invalid>
Call-ID: 04-422-loop@example.invalid
CSeq: 2 INVITE
Contact: <sip:alice@192.0.2.10:5060>
Supported: timer, replaces
Allow: INVITE, ACK, CANCEL, BYE, UPDATE
Session-Expires: 900
Content-Length: 0


[+3s]
SIP/2.0 422 Session Interval Too Small
Via: SIP/2.0/UDP 198.51.100.5:5060;branch=z9hG4bK-proxy-04-422-loop-caller-INVITE-2
Via: SIP/2.0/UDP 192.0.2.10:5060;branch=z9hG4bK-04-422-loop-caller-INVITE-2
From: <sip:alice@example.invalid>;tag=alice1
To: <sip:bob@example.invalid>;tag=reject1
Call-ID: 04-422-loop@example.invalid
CSeq: 2 INVITE
Min-SE: 1800
Content-Length: 0


[+4s]
INVITE sip:bob@example.invalid SIP/2.0
Via: SIP/2.0/UDP 198.51.100.5:5060;branch=z9hG4bK-proxy-04-422-loop-caller-INVITE-3
Via: SIP/2.0/UDP 192.0.2.10:5060;branch=z9hG4bK-04-422-loop-caller-INVITE-3
Max-Forwards: 69
Record-Route: <sip:proxy.example.invalid;lr>
From: <sip:alice@example.invalid>;tag=alice1
To: <sip:bob@example.invalid>
Call-ID: 04-422-loop@example.invalid
CSeq: 3 INVITE
Contact: <sip:alice@192.0.2.10:5060>
Supported: timer, replaces
Allow: INVITE, ACK, CANCEL, BYE, UPDATE
Session-Expires: 900
Content-Length: 0


[+5s]
SIP/2.0 422 Session Interval Too Small
Via: SIP/2.0/UDP 198.51.100.5:5060;branch=z9hG4bK-proxy-04-422-loop-caller-INVITE-3
Via: SIP/2.0/UDP 192.0.2.10:5060;branch=z9hG4bK-04-422-loop-caller-INVITE-3
From: <sip:alice@example.invalid>;tag=alice1
To: <sip:bob@example.invalid>;tag=reject2
Call-ID: 04-422-loop@example.invalid
CSeq: 3 INVITE
Min-SE: 1800
Content-Length: 0

