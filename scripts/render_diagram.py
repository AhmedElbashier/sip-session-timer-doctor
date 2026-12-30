from PIL import Image, ImageDraw, ImageFont
from pathlib import Path

root = Path(__file__).resolve().parent.parent
S = 2
W, H = 1400, 900
im = Image.new("RGB", (W*S, H*S), "#f8fafc")
d = ImageDraw.Draw(im)
F = "/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf"
B = "/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf"

def text(x, y, s, size=20, color="#0f172a", bold=False, anchor="la"):
    d.text((x*S, y*S), s, font=ImageFont.truetype(B if bold else F, size*S), fill=color, anchor=anchor)

def line(points, color="#cbd5e1", width=2):
    d.line([(x*S, y*S) for x,y in points], fill=color, width=width*S)

def rect(box, fill, outline=None, radius=12):
    d.rounded_rectangle([v*S for v in box], radius=radius*S, fill=fill, outline=outline, width=S)

def arrow(panel, y, src, dst, label, color="#334155", dashed=False):
    xs = [panel+260, panel+590]
    x1, x2 = xs[src], xs[dst]
    if dashed:
        step = 1 if x2 > x1 else -1
        for x in range(x1, x2, step*14):
            end = x + step*8
            line([(x,y),(end,y)],color,2)
    else:
        line([(x1,y),(x2,y)],color,3)
    sign = 1 if x2 > x1 else -1
    d.polygon([(x2*S,y*S),((x2-sign*12)*S,(y-7)*S),((x2-sign*12)*S,(y+7)*S)],fill=color)
    text((x1+x2)/2,y-12,label,18,color,True,"ms")

text(40,28,"SIP session timers: the call depends on a successful refresh",34,bold=True)
text(40,78,"Synthetic calls with Session-Expires: 1800; refresher=uac. The caller refreshes.",21,"#475569")

for idx in range(2):
    p=30+idx*680
    rect((p,125,p+660,850),"#ffffff","#e2e8f0",16)
    good=idx==0
    color="#15803d" if good else "#b91c1c"
    text(p+25,145,"Successful refreshes keep the call alive" if good else "A refresh gets no successful response",25,color,True)
    for x,label in [(p+260,"Caller"),(p+590,"Callee")]:
        rect((x-65,194,x+65,235),"#e2e8f0",radius=8)
        text(x,214,label,19,bold=True,anchor="mm")
        line([(x,235),(x,790)],"#cbd5e1",2)
    rows = [
        (285,0,"0 s",0,1,"INVITE", "#334155",False),
        (350,0,"0 s",1,0,"200 OK (Session-Expires: 1800)","#334155",False),
    ]
    if good:
        rows += [
            (425,0,"900 s",0,1,"UPDATE", "#1d4ed8",False),
            (490,0,"900 s",1,0,"200 OK: timer resets","#15803d",False),
            (565,0,"1800 s",0,1,"UPDATE","#1d4ed8",False),
            (630,0,"1800 s",1,0,"200 OK: timer resets","#15803d",False),
            (745,0,"2000 s",0,1,"BYE: normal end","#334155",False),
        ]
    else:
        rows += [
            (425,0,"900 s",0,1,"UPDATE: no 200 OK captured","#b45309",True),
            (665,0,"1768 s",1,0,"BYE: before session expires","#b91c1c",False),
        ]
    for y,_,t,a,b,label,c,dash in rows:
        text(p+22,y,t,18,"#475569",anchor="lm")
        arrow(p,y,a,b,label,c,dash)
    if good:
        text(p+330,815,"Each successful refresh starts a new 1800-second interval",18,"#475569",anchor="mm")
    else:
        text(p+425,535,"Only a 2xx response extends the session.",18,"#b45309",anchor="mm")
        text(p+22,745,"1800 s",18,"#475569",anchor="lm")
        line([(p+260,745),(p+590,745)],"#94a3b8",2)
        text(p+425,733,"Session expiration",18,"#475569",anchor="ms")
        text(p+330,815,"1768 = 1800 - min(32, 1800 / 3)",18,"#475569",anchor="mm")
text(40,866,"RFC 4028: recommended refresh at half the interval; the non-refreshing side sends BYE slightly before expiration.",17,"#475569")
im.resize((W,H),Image.Resampling.LANCZOS).save(root/"docs"/"session-timer-timeline.png",optimize=True)
print("saved")
