#!/usr/bin/env python3
"""Rendert die Übungsbilder nach src/media/. Aufruf: python3 scripts/bilder3d/bilder.py [--klein] [name ...]
Maße in Metern: x = nach vorne, y = oben, z = zur Kamera. Winkel in Grad: 0 = vorne, 90 = oben."""
import math, os, subprocess, sys, tempfile
from PIL import Image
HIER = os.path.dirname(os.path.abspath(__file__)); ZIEL = os.path.join(HIER, '../../src/media')
MAT = dict(bg=(.86, .88, .92, 0), skin=(.70, .40, .26, .10), shirt=(.10, .30, .62, .05), shorts=(.045, .05, .07, .05), shoe=(.80, .80, .82, .15), hair=(.06, .035, .022, .1),
           frame=(.50, .53, .58, .35), pad=(.035, .037, .045, .25), steel=(.62, .64, .68, .6), iron=(.07, .075, .085, .3), lime=(.50, .78, .05, .2), red=(.80, .035, .05, .15), mat=(.12, .42, .42, .02), sole=(.35, .70, .05, .1))
ID = {k: i for i, k in enumerate(MAT)}
UA, FA, TH, SH, TO = .29, .27, .44, .43, .50
def c(a): return math.cos(math.radians(a))
def s(a): return math.sin(math.radians(a))
def add(a, b, k=1): return tuple(x + k * y for x, y in zip(a, b))
def sub(a, b): return add(a, b, -1)
def ln(a): return math.sqrt(sum(x * x for x in a))
def unit(a): l = ln(a) or 1; return tuple(x / l for x in a)
def dot(a, b): return sum(x * y for x, y in zip(a, b))
def mix(a, b, t): return tuple(x + (y - x) * t for x, y in zip(a, b))
def ik(a, t, l1, l2, pole):
    d = sub(t, a); L = ln(d); u = unit(d)
    if L > (l1 + l2) * .999: L = (l1 + l2) * .999; t = add(a, u, L)
    x = (l1 * l1 - l2 * l2 + L * L) / (2 * L); h = math.sqrt(max(0, l1 * l1 - x * x))
    p = unit(add(pole, u, -dot(pole, u))); return add(add(a, u, x), p, h), t

class Szene:
    def __init__(z, ziel=(0, .75), dist=4.3, az=58, hoch=.28, tz=0): z.o = []; z.kam = (ziel, dist, az, hoch); z.tz = tz
    def rc(z, m, a, b, r1, r2=None, g=0): z.o.append('R %d %d %s %.4f %.4f' % (ID[m], g, ' '.join('%.4f' % q for q in (*a, *b)), r1, r2 or r1))
    def box(z, m, p, ang, hx, hy, hz, r=.02): z.o.append('B %d %.4f %.4f %.4f %.4f %.4f %.4f %.4f %.4f' % (ID[m], *(p if len(p) == 3 else (*p, 0)), math.radians(ang), hx, hy, hz, r))
    def cyl(z, m, p, r, hz, rr=.01): z.o.append('Z %d %.4f %.4f %.4f %.4f %.4f %.4f' % (ID[m], *(p if len(p) == 3 else (*p, 0)), r, hz, rr))
    def rohr(z, *pts, m='frame', r=.028, spiegel=False):
        for a, b in zip(pts, pts[1:]):
            z.rc(m, a, b, r)
            if spiegel: z.rc(m, (*a[:2], -a[2]), (*b[:2], -b[2]), r)
    def pfeil(z, a, b, zz=.36):
        a, b = (*a, zz), (*b, zz); u = unit(sub(b, a)); w = math.degrees(math.atan2(u[1], u[0])); z.rc('red', a, b, .022)
        for q in (145, -145): z.rc('red', b, add(b, (c(w + q), s(w + q), 0), .12), .022)

    def mensch(z, hip, torso=90, bend=0, kopf=None, hand=None, fuss=None, ell=(-.2, -1, .6), knie=(1, .4, .12), zeh=0, dreh=0, mark=False, kr=0, schulter=0):
        """hand/fuss: ein Ziel (gespiegelt) oder Paar [nah, fern]; z positiv = außen."""
        H = (*hip, 0); d = (c(torso), s(torso), 0); f = (d[1], -d[0], 0)
        S = add(H, d, TO); M = add(add(H, d, TO * .5), f, bend)
        q = (s(dreh), 0, c(dreh))                                    # Schulterachse, bei dreh != 0 verdreht
        fs = (f[0] * c(dreh), f[1], -s(dreh)) if dreh else f
        bez = lambda t: tuple((1 - t) ** 2 * a + 2 * t * (1 - t) * b + t * t * e for a, b, e in zip(H, add(M, sub(M, mix(H, S, .5))), S))
        qer = lambda m, p, w, r, ax=(0, 0, 1), g=1: z.rc(m, add(p, ax, -w), add(p, ax, w), r, r, g)
        qer('shorts', H, .075, .108); qer('shorts', add(bez(.14), f, -.015), .07, .105)
        for t, w, r in ((.30, .068, .094), (.42, .075, .094), (.56, .088, .101), (.72, .10, .108), (.86, .105, .098)):
            qer('red' if mark and t < .6 else 'shirt', bez(t), w, r + (.004 if mark and t < .6 else 0), mix((0, 0, 1), q, t) if dreh else (0, 0, 1))
        sl = add(S, d, schulter); qer('shirt', add(sl, d, -.005), .135, .062, q)
        kd = kopf if kopf is not None else torso; k = (c(kd), s(kd), 0); kf = (k[1] * c(dreh), -k[0], -k[1] * s(dreh))
        nb = add(S, d, .02); N = add(nb, k, .11); z.rc('skin', nb, N, .052, .05, 2)
        K = add(N, k, .085); z.rc('skin', add(add(K, k, -.045), kf, .022), add(K, k, .035), .062, .083, 2)
        z.rc('skin', add(add(K, kf, .088), k, -.01), add(add(K, kf, .098), k, -.03), .012, .014, 2)
        z.rc('hair', add(add(K, k, .05), kf, -.012), add(add(K, k, .01), kf, -.034), .084, .078, 2)
        for i, sg in enumerate((1, -1)):
            for o in (K,): z.rc('skin', add(add(o, q, sg * .082), k, -.01), add(add(o, q, sg * .084), k, .015), .014, .016, 2)
            pick = lambda p: p[i] if isinstance(p, list) else p
            spg = lambda p: (p[0], p[1], p[2] * sg)
            # Arm
            A = add(sl, q, sg * .185); e, h = ik(A, spg(pick(hand)), UA, FA, spg(pick(ell)))
            z.rc('shirt', A, mix(A, e, .50), .063, .057, 1); z.rc('skin', mix(A, e, .4), e, .049, .041, 1)
            z.rc('skin', e, mix(e, h, .35), .041, .043, 1); z.rc('skin', mix(e, h, .35), h, .043, .030, 1)
            u = unit(sub(h, e)); z.rc('skin', add(h, u, .02), add(h, u, .062), .037, .040, 1)
            # Bein
            B = add(H, (0, 0, sg * .095)); kn, an = ik(B, spg(pick(fuss)), TH, SH, spg(pick(knie)))
            z.rc('shorts', B, mix(B, kn, .62), .096, .083, 1); z.rc('skin', mix(B, kn, .45), kn, .076, .055, 1)
            w = unit(sub(an, kn)); hinten = add(sub(B, kn), w, -dot(sub(B, kn), w)); hinten = unit(hinten) if ln(hinten) > .03 else add((0, 0, 0), f, -1)
            z.rc('skin', kn, an, .053, .036, 1); z.rc('skin', add(mix(kn, an, .18), hinten, .016), add(mix(kn, an, .42), hinten, .020), .050, .046, 1)
            t = pick(zeh); tv = (c(t), s(t), 0); dn = (s(t), -c(t), 0)
            z.rc('shoe', add(add(an, dn, .030), tv, -.035), add(add(an, dn, .038), tv, .14), .046, .036, 3)
            z.rc('sole', add(add(an, dn, .052), tv, -.035), add(add(an, dn, .052), tv, .14), .032, .026, 3)
        z.S, z.d, z.f = S, d, f
    def punkt(z, l, v, q): return tuple(a + l * b + v * e for a, b, e in zip((z.S), z.d, z.f))[:2] + (q,)

    def speichern(z, name, b, h, aa):
        (tx, ty), dist, az, hoch = z.kam; t = (tx, ty, z.tz); r = dist * math.cos(hoch)
        cam = (tx + r * c(az), ty + dist * math.sin(hoch), z.tz + r * s(az))
        txt = 'C ' + ' '.join('%.4f' % q for q in (*cam, *t, 24)) + '\n' + '\n'.join('M %d %.3f %.3f %.3f %.3f' % (ID[k], *v) for k, v in MAT.items()) + '\n' + '\n'.join(z.o) + '\n'
        with tempfile.TemporaryDirectory() as td:
            open(td + '/s', 'w').write(txt); subprocess.run([EXE, td + '/s', td + '/o', str(b), str(h), str(aa)], check=True)
            Image.open(td + '/o').save(name, quality=80, method=6)

def brust(torso, hip, l=-.12, v=.17, q=-.10, bend=0):
    """Handziel vor der Brust, l entlang des Rückens ab Schulterhöhe, v nach vorne."""
    d = (c(torso), s(torso)); f = (d[1], -d[0]); return (hip[0] + d[0] * (TO + l) + f[0] * v, hip[1] + d[1] * (TO + l) + f[1] * v, q)

# ---------- Geräteteile ----------
def sitz(z, x=0, lehne=True, hoehe=.44, ang=96, vorne=.26):
    z.box('pad', (x + (vorne - .16) / 2, hoehe - .035), 0, (vorne + .16) / 2, .04, .19, .035); z.rohr((x + .05, hoehe - .06, 0), (x + .05, .04, 0), r=.04)
    z.rohr((x - .42, .035, 0), (x + .24, .035, 0)); z.rohr((x - .42, .035, -.26), (x - .42, .035, .26)); z.rohr((x + .24, .035, -.24), (x + .24, .035, .24))
    if lehne:
        a = (x - .165, hoehe + .02); m = add(a, (c(ang), s(ang)), .34); z.box('pad', m, ang, .33, .038, .17, .035); z.rohr((x - .23, .04, 0), (x - .25, hoehe + .5, 0), r=.034)
def turm(z, x, zz=0, h=1.5, n=9, weg=0):
    for q in (-.17, .17): z.rohr((x, .02, zz + q), (x, h, zz + q), r=.024)
    z.box('frame', (x, h, zz), 0, .06, .035, .22); z.box('frame', (x, .035, zz), 0, .14, .035, .24)
    for i in range(n): z.box('iron', (x, .11 + i * .062 + (weg if i > n - 4 else 0), zz), 0, .065, .027, .145, .006)
def hantel(z, p, quer=True):
    if quer:
        z.cyl('steel', p, .016, .12)
        for q in (-.12, .12): z.cyl('iron', (p[0], p[1], p[2] + q), .075, .045, .012)
def matte(z, a=-1.0, b=1.0): z.box('mat', ((a + b) / 2, .008), 0, (b - a) / 2, .010, .36, .008)
B = {}
def bild(f): B[f.__name__.replace('_x', '-x').replace('_1', '-1').replace('_2', '-2')] = f; return f

# ---------- Beinpresse ----------
def beinpresse(d, x=False):
    z = Szene((.30, .66), 5.3, 62); hip = (0, .40) if not x else (.10, .50)
    z.box('pad', (-.36, .62), 132, .42, .04, .20, .035); z.box('pad', (.0, .27), -20, .17, .04, .20, .035); z.box('pad', (-.62, .98), 132, .10, .045, .12, .035)
    u = (c(38), s(38)); P0 = (0, .40); fp = add(P0, u, d)
    for q in (-.30, .30): z.rohr((-.1, .06, q), (1.28, 1.14, q), r=.026, m='steel'); z.rohr((1.28, 1.14, q), (1.28, .03, q)); z.rohr((-.5, .03, q), (1.28, .03, q))
    z.rohr((1.28, .03, -.3), (1.28, .03, .3)); z.rohr((-.5, .03, -.3), (-.5, .03, .3)); z.rohr((-.5, .03, 0), (-.5, .72, 0), r=.034); z.rohr((0, .03, 0), (0, .24, 0), r=.034)
    pl = add(fp, u, .115); z.box('frame', (*pl, 0), 38, .018, .25, .27, .015); ax = add(pl, u, .14); z.rohr((*pl, 0), (*ax, 0), r=.04); z.rohr((*ax, -.52), (*ax, .52), m='steel', r=.02)
    for q in (-.44, -.37, .37, .44): z.cyl('iron', (*ax, q), .19, .028, .01)
    z.mensch(hip, 132 if not x else 142, 0 if not x else -.10, 118, hand=(.10, .30, .27) if not x else (.06, .32, .27), fuss=(*fp, .11), zeh=128, knie=(-.5, 1, .15), ell=(-.6, -.4, .5), mark=x)
    if x: z.pfeil((.02, .12), (.07, .30))
    return z
@bild
def beinpresse_1(): return beinpresse(.56)
@bild
def beinpresse_2(): return beinpresse(.80)
@bild
def beinpresse_x(): return beinpresse(.46, True)

# ---------- Brustpresse ----------
def brustpresse(hx, x=False):
    z = Szene((.02, .76), 5.0, 50); sitz(z); turm(z, -.62, h=1.6); hy = .93
    for q in (1, -1):
        z.rohr((-.28, .30, q * .40), (hx + .03, hy - .20, q * .40), (hx + .03, hy + .03, q * .40), r=.026); z.rohr((hx + .03, hy + .03, q * .40), (hx + .03, hy + .03, q * .22), m='pad', r=.022)
    z.rohr((-.28, .30, -.40), (-.28, .30, .40), r=.03)
    z.mensch((0 if not x else .04, .545), 94 if not x else 98, 0 if not x else .115, 90, hand=(hx - .03, hy + .03, .31), fuss=(.46, .085, .17), ell=(-.3, -.35, 1), mark=x)
    if x: z.pfeil((-.36, .80), (-.12, .80), .30)
    return z
@bild
def brustpresse_1(): return brustpresse(.24)
@bild
def brustpresse_2(): return brustpresse(.56)
@bild
def brustpresse_x(): return brustpresse(.50, True)

# ---------- Latzug ----------
def latzug(h, t=93, b=0, x=False):
    z = Szene((.18, 1.03), 6.0, 128 if not x else 62, .2); sitz(z, lehne=False); turm(z, .78, h=2.08, weg=0 if h[1] > 1.4 else .25)
    z.rohr((.78, 2.08, 0), (h[0], 2.08, 0), r=.034); z.cyl('iron', (h[0], 2.04, 0), .05, .02); z.rohr((h[0], 2.0, 0), (h[0], h[1] + .06, 0), m='iron', r=.007)
    z.rohr((h[0], h[1] + .05, -.36), (h[0], h[1] + .05, .36), m='steel', r=.017); z.rohr((h[0], h[1] + .05, .36), (h[0], h[1] - .03, .56), m='steel', r=.017, spiegel=True)
    z.rohr((.46, .04, 0), (.46, .69, 0)); z.rohr((.36, .70, -.23), (.36, .70, .23), m='pad', r=.055); z.rohr((.46, .69, 0), (.36, .70, 0))
    z.mensch((0, .545), t, b, 80 if not x else 105, hand=(h[0] - .01, h[1], .42), fuss=(.40, .085, .13), ell=(-.3, -1, .5), mark=x, schulter=.03 if h[1] > 1.4 else 0)
    if x: z.pfeil((.06, 1.56), (-.28, 1.46), .0)
    return z
@bild
def latzug_1(): return latzug((.12, 1.50))
@bild
def latzug_2(): return latzug((.17, 1.03), 98)
@bild
def latzug_x(): return latzug((.02, .92), 128, .07, True)

# ---------- Rückenstrecker 45° ----------
def strecker(t, b=0, x=False):
    z = Szene((.0, .84 if not x else .95), 4.9 if not x else 5.3, 60); hip = (0, .86); an = add(hip, (c(225), s(225)), .86)
    z.box('pad', add(add(hip, (c(225), s(225)), .10), (c(-45), s(-45)), .150), 45, .14, .05, .20, .045)
    z.rohr((*add(an, (c(135), s(135)), .10), -.26), (*add(an, (c(135), s(135)), .10), .26), m='pad', r=.055)
    z.box('frame', add(an, (c(225), s(225)), .12), -45, .17, .014, .22)
    z.rohr((.16, .70, 0), (.10, .50, 0), (-.72, .10, 0), r=.034); z.rohr((.10, .50, 0), (.42, .035, 0), r=.034); z.rohr((.42, .035, -.3), (.42, .035, .3)); z.rohr((-.72, .035, -.3), (-.72, .035, .3)); z.rohr((-.72, .035, 0), (.42, .035, 0))
    z.mensch(hip, t, b, t, hand=brust(t, hip, -.13, .18, -.09), fuss=(*an, .10), zeh=-45, knie=(1, -1, 0), ell=(*[(c(t - 90)) * .4 - c(t) * .7, s(t - 90) * .4 - s(t) * .7], .8), mark=x)
    if x: z.pfeil((.30, 1.78), (-.04, 1.82), .0)
    return z
@bild
def strecker_1(): return strecker(-42)
@bild
def strecker_2(): return strecker(45)
@bild
def strecker_x(): return strecker(82, .10, True)

# ---------- Matte ----------
def bird(arm=False, hoch=False):
    z = Szene((.08 if not hoch else .16, .42 if not hoch else .52), 5.3 if arm else 4.6, 66, .22); matte(z, -.75, .95); t = 9
    f1 = (-.42, .085, .10); fl = (-.86, .56, .10) if not hoch else (-.68, 1.03, .10)
    z.mensch((0, .50), t, .015 if not hoch else .11, 4, hand=[(.50, .07, .19), (.50, .07, .19) if not arm else (1.02, .66 if not hoch else .84, .19)],
             fuss=[fl if arm else f1, f1], knie=[(0, -1, 0) if arm else (1, -1, 0), (1, -1, 0)], zeh=[(-100 if not hoch else -150) if arm else 180, 180], ell=(-1, 0, .3), mark=hoch)
    if hoch: z.pfeil((-.62, .50), (-.62, .80), .25)
    return z
@bild
def birddog_1(): return bird()
@bild
def birddog_2(): return bird(True)
@bild
def birddog_x(): return bird(True, True)
def plank(x=False):
    z = Szene((-.46, .32), 5.0, 66, .22); matte(z, -1.5, .55); hip = (-.40, .285) if not x else (-.40, .175); t = 11 if not x else 24
    z.mensch(hip, t, .0 if not x else .05, 5, hand=(.33, .065, .16), fuss=(-1.25, .13, .09), knie=(0, -1, 0), zeh=-72, ell=(-.15, -1, .1), mark=x)
    if x: z.pfeil((-.36, .66), (-.36, .40), .1)
    return z
@bild
def plank_1(): return plank()
@bild
def plank_x(): return plank(True)
def bridge(h, t, b=0, x=False):
    z = Szene((-.14, .34 if not x else .44), 4.4, 62, .24); matte(z, -1.0, .7)
    z.mensch((0, h), t, b, 180, hand=(.06, .055, .27), fuss=(.44, .085, .11), knie=(.2, 1, .05), ell=(-.2, -.2, 1), mark=x)
    if x: z.pfeil((-.2, .68), (-.2, .94), 0)
    return z
@bild
def bridge_1(): return bridge(.12, 180)
@bild
def bridge_2(): return bridge(.335, 205)
@bild
def bridge_x(): return bridge(.46, 220, .10, True)
def bug(aus=False, x=False):
    z = Szene((-.05, .36), 4.9, 62, .26); matte(z, -1.05, .95); h = (-.46, .68, .19); f = (.43, .56, .10)
    z.mensch((0, .12), 180, 0 if not x else .085, 180, hand=[h, h if not aus else (-.98, .24, .19)], fuss=[f if not aus else (.85, .17 if not x else .12, .10), f], knie=(-.3, 1, 0), zeh=[90 if not aus else 80, 90], ell=(.2, 0, 1), mark=x)
    if x: z.pfeil((-.24, .36), (-.24, .60), .25)
    return z
@bild
def deadbug_1(): return bug()
@bild
def deadbug_2(): return bug(True)
@bild
def deadbug_x(): return bug(True, True)

# ---------- Beinbeuger / Beinstrecker ----------
def beine(an, beuger, x=False):
    z = Szene((.14, .72), 5.0, 48); sitz(z, vorne=.36); turm(z, -.62, h=1.5); k = (.44, .56); hip = (0, .545) if not x else (.06, .66)
    u = unit(sub(an, k)); v = (-u[1], u[0]) if beuger else (u[1], -u[0])
    if beuger: v = (u[1], -u[0])
    else: v = (-u[1], u[0])
    r = add(add(k, u, .36), v, .095); z.rohr((*r, -.20), (*r, .20), m='pad', r=.052)
    z.cyl('frame', (*k, .27), .06, .025); z.rohr((*k, .27), (*add(r, (0, 0)), .27), r=.024); z.rohr((*r, .27), (*r, .18), r=.018); z.rohr((*k, .27), (.30, .40, .27), (.1, .40, .12), r=.024)
    if beuger: z.rohr((.30, .70, -.20), (.30, .70, .20), m='pad', r=.048); z.rohr((.30, .70, .24), (.36, .42, .24), r=.02)
    z.rohr((.02, .40, .18), (.02, .40, .26), (.02, .58, .26), r=.016, spiegel=True)
    z.mensch(hip, 96 if not x else 84, 0 if not x else .06, 90, hand=(.02, .60, .27), fuss=(*an, .10), zeh=math.degrees(math.atan2(u[1], u[0])) + 80, knie=(.3, 1, 0), ell=(-1, -.2, .3), mark=x)
    if x: z.pfeil((.12, .22), (.12, .50), .34)
    return z
@bild
def beinbeuger_1(): return beine((.86, .52), True)
@bild
def beinbeuger_2(): return beine((.30, .17), True)
@bild
def beinbeuger_x(): return beine((.34, .18), True, True)
@bild
def beinstrecker_1(): return beine((.40, .14), False)
@bild
def beinstrecker_2(): return beine((.86, .60), False)
@bild
def beinstrecker_x(): return beine((.85, .66), False, True)

# ---------- Kabelrudern ----------
def kabel(h, t=90, b=0, x=False):
    z = Szene((.42, .68), 4.9, 66); z.box('pad', (-.02, .36), 0, .34, .04, .17, .035); z.rohr((-.28, .035, 0), (-.28, .33, 0), r=.034); z.rohr((.25, .035, 0), (.25, .33, 0), r=.034); z.rohr((-.28, .035, 0), (1.25, .035, 0)); z.rohr((-.28, .035, -.25), (-.28, .035, .25))
    turm(z, 1.28, h=1.5, weg=.2 if h[0] < .4 else .02); z.cyl('iron', (1.18, .70, 0), .05, .02); z.rohr((1.18, .70, 0), (h[0] + .08, h[1], 0), m='iron', r=.008)
    z.rohr((h[0] + .08, h[1], 0), (h[0] + .02, h[1] + .06, 0), (h[0] + .02, h[1] - .06, 0), (h[0] + .08, h[1], 0), m='steel', r=.013)
    for q in (.15, -.15): z.box('frame', (.855, .405, q), 112, .14, .014, .075, .012); z.rohr((.865, .38, q), (.97, .05, q), r=.022)
    z.mensch((0, .505), t, b, 88 if not x else 40, hand=(h[0] - .03, h[1], .035), fuss=(.755, .395, .13), zeh=112 - 10, knie=(0, 1, .05), ell=(-.6, -1, .35), mark=x)
    if x: z.pfeil((-.28, 1.18), (-.02, 1.0), .1)
    return z
@bild
def kabelrudern_1(): return kabel((.55, .90), 88)
@bild
def kabelrudern_2(): return kabel((.17, .78), 93)
@bild
def kabelrudern_x(): return kabel((.74, .74), 62, -.115, True)

# ---------- Schulterdrücken ----------
def schulter(hy, x=False):
    z = Szene((-.02, .86), 5.4, 48); sitz(z); turm(z, -.66, h=1.7)
    z.rohr((-.50, 1.0, .40), (.05, hy + .04, .40), r=.026, spiegel=True); z.rohr((-.50, 1.0, -.40), (-.50, 1.0, .40), r=.03); z.rohr((-.66, 1.0, 0), (-.50, 1.0, 0), r=.03); z.rohr((.05, hy + .04, .40), (.05, hy + .04, .22), m='pad', r=.022, spiegel=True)
    z.mensch((0 if not x else .05, .545), 95 if not x else 100, 0 if not x else .12, 90, hand=(.05, hy, .31), fuss=(.46, .085, .17), ell=(.1, -1, .8), mark=x, schulter=.02 if hy > 1.3 else 0)
    if x: z.pfeil((-.36, .80), (-.12, .80), .30)
    return z
@bild
def schulter_1(): return schulter(1.12)
@bild
def schulter_2(): return schulter(1.50)
@bild
def schulter_x(): return schulter(1.42, True)

# ---------- Rückenstrecker-Maschine ----------
def rmasch(t, b=0, x=False):
    z = Szene((0, .74), 4.8, 60); sitz(z, lehne=False); turm(z, -.70, h=1.4); hip = (0, .545); d = (c(t), s(t)); f = (d[1], -d[0])
    p = add(add(hip, d, .42), f, -.165); z.rohr((*p, -.20), (*p, .20), m='pad', r=.06)
    z.cyl('frame', (0, .50, .30), .07, .025); z.rohr((0, .50, .30), (*p, .30), r=.026); z.rohr((*p, .30), (*p, .18), r=.02); z.rohr((0, .50, .30), (0, .04, .30), r=.026); z.rohr((0, .04, .30), (0, .04, 0), r=.026)
    z.box('frame', (.56, .10), 20, .15, .014, .22); z.rohr((.40, .035, 0), (.60, .06, 0))
    z.mensch(hip, t, b, t + (8 if t < 80 else 0), hand=brust(t, hip, -.13, .18, -.09), fuss=(.50, .19, .12), zeh=20, knie=(.5, 1, 0), ell=(c(t - 90) * .4 - c(t) * .7, s(t - 90) * .4 - s(t) * .7, .8), mark=x)
    if x: z.pfeil((.06, 1.56), (-.28, 1.45), .0)
    return z
@bild
def rueckenmaschine_1(): return rmasch(62, -.01)
@bild
def rueckenmaschine_2(): return rmasch(94)
@bild
def rueckenmaschine_x(): return rmasch(124, .085, True)

# ---------- Pallof Press (von schräg vorne) ----------
def pallof(v, dr=0):
    z = Szene((.05, .90), 5.8, 30, .24, .42); turm(z, -.05, 1.15, h=1.75); z.rohr((0, .1, .92), (0, 1.7, .92), m='steel', r=.018)
    q = (v * c(dr), 1.22, v * s(dr))
    z.cyl('iron', (0, 1.22, .92), .05, .03); z.rohr((0, 1.22, .92), q, m='iron', r=.008); z.rohr((q[0], q[1] - .04, q[2]), (q[0], q[1] + .04, q[2]), m='steel', r=.016)
    hd = [(q[0] - .03, q[1], q[2] + .025), (q[0] - .03, q[1], -(q[2] - .025))]
    z.mensch((0, .90), 90, 0, 90, hand=hd, fuss=(.0, .085, .20), knie=(1, 0, .1), ell=(-.1, -1, .5), dreh=-dr, mark=bool(dr))
    if dr:
        k = [(.40 * c(w), 1.0, .40 * s(w)) for w in range(-40, 61, 10)]; z.rohr(*k, m='red', r=.022)
        z.rohr(k[-1], (.31 * c(40), 1.0, .31 * s(40)), m='red', r=.022); z.rohr(k[-1], (.50 * c(45), 1.0, .50 * s(45)), m='red', r=.022)
    return z
@bild
def pallof_1(): return pallof(.24)
@bild
def pallof_2(): return pallof(.56)
@bild
def pallof_x(): return pallof(.50, 42)

# ---------- Kniebeuge zur Bank ----------
def squat(hip, t, b=0, x=False, kopf=88):
    z = Szene((-.12, .84), 5.4, 56); z.box('pad', (-.46, .41), 0, .20, .04, .42, .035)
    for q in (-.3, .3): z.rohr((-.46, .37, q), (-.46, .04, q), r=.032); z.rohr((-.62, .035, q), (-.30, .035, q))
    h = brust(t, hip, -.10, .25, .045); z.mensch(hip, t, b, kopf, hand=(h[0], h[1], .045), fuss=(0, .085, .17), knie=(1, .1, .25), ell=(.1, -1, .25), mark=x)
    m = (h[0] + .03, h[1] + .02); z.rohr((m[0], m[1] - .12, 0), (m[0], m[1] + .06, 0), m='steel', r=.018)
    for q in (.07, -.15): z.box('iron', (m[0], m[1] + q), 0, .065, .04, .065, .02)
    if x: z.pfeil((-.36, 1.28), (-.12, 1.10), .1)
    return z
@bild
def kniebeuge_1(): return squat((-.02, .94), 89)
@bild
def kniebeuge_2(): return squat((-.36, .555), 66, kopf=80)
@bild
def kniebeuge_x(): return squat((-.32, .62), 40, -.125, True, 25)

# ---------- Rudern mit Brustpolster ----------
def brudern(hx, t=86, b=0, x=False, hy=.92):
    z = Szene((.28, .74), 4.9, 60); sitz(z, lehne=False); turm(z, .98, h=1.45, weg=.2 if hx < .3 else 0)
    z.box('pad', (.215, .90), 88, .17, .04, .13, .035); z.rohr((.25, .88, 0), (.62, .72, 0), (.62, .04, 0), r=.034); z.rohr((.42, .035, 0), (.98, .035, 0))
    z.rohr((.80, .34, -.33), (.80, .34, .33)); z.rohr((.80, .34, .33), (hx + .10, hy - .06, .33), (hx + .03, hy, .33), r=.024, spiegel=True); z.rohr((hx + .02, hy, .33), (hx + .02, hy, .20), m='pad', r=.021, spiegel=True)
    z.mensch((0, .545), t, b, 88, hand=(hx - .01, hy, .26), fuss=(.44, .085, .22), ell=(-.6, -.6, .5), mark=x)
    if x: z.pfeil((.16, 1.56), (-.18, 1.54), .0)
    return z
@bild
def brustrudern_1(): return brudern(.54)
@bild
def brustrudern_2(): return brudern(.12)
@bild
def brustrudern_x(): return brudern(.04, 112, .07, True)

# ---------- Schrägbankdrücken ----------
def schraeg(h, x=False):
    z = Szene((-.12, .72), 4.6, 52, .26); hip = (0, .50) if not x else (.03, .63)
    z.box('pad', (-.42, .62), 146, .42, .04, .16, .035); z.box('pad', (.06, .36), 4, .16, .04, .16, .035); z.rohr((.06, .33, 0), (.06, .04, 0), r=.034); z.rohr((-.55, .66, 0), (-.40, .04, 0), r=.034); z.rohr((-.6, .035, 0), (.2, .035, 0)); z.rohr((-.6, .035, -.28), (-.6, .035, .28)); z.rohr((.2, .035, -.2), (.2, .035, .2))
    z.mensch(hip, 146 if not x else 156, 0 if not x else .11, 146, hand=h, fuss=(.46, .085, .20), knie=(.3, 1, .25), ell=(.25, -1, .7), mark=x)
    for q in (1, -1): hantel(z, (h[0], h[1] + .04, q * h[2]))
    if x: z.pfeil((.02, .12), (.02, .42), .3)
    return z
@bild
def schraegbank_1(): return schraeg((-.30, .98, .37))
@bild
def schraegbank_2(): return schraeg((-.36, 1.29, .20))
@bild
def schraegbank_x(): return schraeg((-.36, 1.20, .28), True)

# ---------- Seitheben ----------
def seit(h, x=False):
    z = Szene((0, .92), 5.2, 14, .16); up = h[0] > 1.1
    z.mensch((0, .90), 90, 0, 90, hand=(.04, h[0], h[1]), fuss=(0, .085, .15), knie=(1, 0, .1), ell=(-.5, -1, .6) if not up else (-.6, -.3, 0), schulter=.05 if x else 0)
    u = (0, -.35, 1) if up else (0, -1, .1); n = ln(u)
    for q in (1, -1):
        m = (.04, h[0] + .042 * u[1] / n, q * (h[1] + .042 * u[2] / n))
        z.rc('steel', add(m, (1, 0, 0), -.10), add(m, (1, 0, 0), .10), .016)
        for e in (-.10, .10): z.rc('iron', add(m, (1, 0, 0), e - .015), add(m, (1, 0, 0), e + .015), .05)
    if x:
        for q in (1, -1): z.rc('red', (.12, 1.50, q * .27), (.12, 1.70, q * .27), .018); z.rc('red', (.12, 1.71, q * .27), (.12, 1.64, q * .33), .018); z.rc('red', (.12, 1.71, q * .27), (.12, 1.64, q * .21), .018)
    return z
@bild
def seitheben_1(): return seit((.86, .27))
@bild
def seitheben_2(): return seit((1.34, .70))
@bild
def seitheben_x(): return seit((1.66, .62), True)

# ---------- Trizepsdrücken am Kabel ----------
def trizeps(h, t=86, b=0, x=False, ell=(-1, -.35, .1)):
    z = Szene((.28, 1.0), 6.0, 62, .18); turm(z, .86, h=2.0, weg=0 if h[1] > 1.0 else .16); p = .36
    z.rohr((.86, 2.0, 0), (p, 2.0, 0), r=.034); z.cyl('iron', (p, 1.95, 0), .05, .02); z.rohr((p, 1.92, 0), (h[0], h[1] + .02, 0), m='iron', r=.007); z.rohr((h[0], h[1], -.20), (h[0], h[1], .20), m='steel', r=.017)
    z.mensch((0, .90), t, b, t + 2, hand=(h[0] - .03, h[1] + .02, .13), fuss=(.02, .085, .14), knie=(1, 0, .1), ell=ell, mark=x)
    if x: z.pfeil((-.30, 1.42), (.0, 1.30), .30)
    return z
@bild
def trizeps_1(): return trizeps((.29, 1.20))
@bild
def trizeps_2(): return trizeps((.24, .86))
@bild
def trizeps_x(): return trizeps((.36, .84), 58, -.10, True, (-.2, .5, 1))

# ---------- Bizepscurls sitzend ----------
def bizeps(h, x=False):
    z = Szene((.02, .74), 4.9, 50); sitz(z)
    z.mensch((0 if not x else .05, .545), 95 if not x else 101, 0 if not x else .12, 92, hand=h, fuss=(.46, .085, .17), knie=(1, 1, .1), ell=(-.5, -1, .1), mark=x)
    for q in (1, -1): hantel(z, (h[0] + .02, h[1] + (.04 if h[1] > .8 else -.04), q * h[2]))
    if x: z.pfeil((-.36, .80), (-.12, .80), .30)
    return z
@bild
def bizeps_1(): return bizeps((-.02, .52, .33))
@bild
def bizeps_2(): return bizeps((.20, .98, .30))
@bild
def bizeps_x(): return bizeps((.22, 1.02, .30), True)

# ---------- Face Pull ----------
def facepull(h, t=90, b=0, x=False):
    z = Szene((.38, .98), 6.1, 56, .2); turm(z, .98, h=1.9, weg=0 if h[2] < .1 else .2); z.rohr((.88, .1, 0), (.88, 1.85, 0), m='steel', r=.018)
    y = 1.58; z.cyl('iron', (.86, y, 0), .05, .03); k = (h[0] + .20, (h[1] + y) / 2, 0); z.rohr((.86, y, 0), k, m='iron', r=.008)
    for q in (1, -1): z.rohr(k, (h[0], h[1], q * h[2]), m='pad', r=.014)
    z.mensch((0, .90), t, b, t if not x else 100, hand=(h[0], h[1], h[2]), fuss=(.02, .085, .15), knie=(1, 0, .1), ell=(-.4, -.1, 1), mark=x)
    if x: z.pfeil((.02, 1.80), (-.30, 1.72), .0)
    return z
@bild
def facepull_1(): return facepull((.50, 1.46, .07))
@bild
def facepull_2(): return facepull((.16, 1.56, .27))
@bild
def facepull_x(): return facepull((.02, 1.46, .25), 114, .08, True)

if __name__ == '__main__':
    a = sys.argv[1:]; klein = '--klein' in a; a = [q for q in a if q[0] != '-']; out = os.environ.get('ZIEL', ZIEL); os.makedirs(out, exist_ok=True)
    EXE = os.path.join(tempfile.gettempdir(), 'kk-render'); subprocess.run(['gcc', '-O3', '-march=native', '-ffast-math', '-w', '-o', EXE, HIER + '/render.c', '-lm', '-lpthread'], check=True)
    for k, f in B.items():
        if a and not any(k.startswith(q) for q in a): continue
        f().speichern(f'{out}/{k}.webp', *((320, 280, 1) if klein else (800, 700, 2)))
