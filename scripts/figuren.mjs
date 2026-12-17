// Zeichnet die eigenen Übungsbilder (Haltung und typische Fehler) nach src/media/.
// Aufruf: node scripts/figuren.mjs. Winkel in Grad: 0 = rechts, 90 = unten, 180 = links, -90 = oben.
import { writeFileSync } from 'node:fs';
const INK = '#2b2b2b', RED = '#D92D3A', PAD = '#d5d9e3';
const L = { torso: 58, ua: 28, fa: 27, th: 45, sh: 43 };
const rad = a => a * Math.PI / 180, at = (p, a, l) => [p[0] + Math.cos(rad(a)) * l, p[1] + Math.sin(rad(a)) * l];
const f = n => Math.round(n * 10) / 10, P = p => f(p[0]) + ' ' + f(p[1]);
const tube = (d, w, fill = '#fff') => `<path d="${d}" stroke="${INK}" stroke-width="${w + 5}"/><path d="${d}" stroke="${fill}" stroke-width="${w}"/>`;
const line = (pts, w = 4, c = INK) => `<path d="M${pts.map(P).join('L')}" stroke="${c}" stroke-width="${w}"/>`;
const pad = (a, b, w = 11) => tube(`M${P(a)}L${P(b)}`, w, PAD);
const floor = (x1 = 10, x2 = 250, y = 172) => line([[x1, y], [x2, y]], 3, '#9aa0ae');
const mat = (x1, x2) => floor() + pad([x1, 168], [x2, 168], 4);
const stack = (x, y = 70) => `<rect x="${x}" y="${y}" width="26" height="${172 - y}" rx="3" fill="${PAD}" stroke="${INK}" stroke-width="3"/>` + [1, 2, 3, 4].map(i => line([[x, y + i * 18], [x + 26, y + i * 18]], 2)).join('');

/** Figur von der Seite. bend: Krümmung des Rückens in Pixeln (Vorzeichen = Seite). */
function fig({ hip, torso, bend = 0, head, near, far, mark, hands = '' }) {
  const sh = at(hip, torso, L.torso), mid = at(at(hip, torso, L.torso * 0.5), torso + 90, bend * 2);
  const limb = (o, d) => {
    if (!o) return '';
    let s = '';
    if (o.leg) { const k = at(hip, o.leg[0], L.th), a = at(k, o.leg[1], L.sh), t = at(a, o.leg[2], 13); s += tube(`M${P(a)}L${P(t)}`, 6) + tube(`M${P(hip)}L${P(k)}L${P(a)}`, 12); }
    if (o.arm) { const s0 = at(hip, torso, L.torso - 5), e = at(s0, o.arm[0], L.ua), h = at(e, o.arm[1], L.fa); s += tube(`M${P(s0)}L${P(e)}L${P(h)}`, 8) + `<circle cx="${f(h[0])}" cy="${f(h[1])}" r="5" fill="#fff" stroke="${INK}" stroke-width="2.5"/>`; d.h = h; }
    return s;
  };
  const body = `M${P(hip)}Q${P(mid)} ${P(sh)}`, hd = at(sh, head ?? torso, 21), d = {};
  const back = limb({ arm: far?.arm, leg: far?.leg }, d);
  const legN = limb({ leg: near?.leg }, d), armN = limb({ arm: near?.arm }, d);
  let m = '';
  if (mark) m = `<path d="${body}" stroke="${RED}" stroke-width="7"/>`;
  return back + `<path d="M${P(sh)}L${P(hd)}" stroke="${INK}" stroke-width="11"/><path d="M${P(sh)}L${P(hd)}" stroke="#fff" stroke-width="6"/>`
    + tube(body, 21) + `<circle cx="${f(hd[0])}" cy="${f(hd[1])}" r="12" fill="#fff" stroke="${INK}" stroke-width="3"/>` + legN + m + armN;
}
const arrow = (a, b, c = RED) => {
  const g = Math.atan2(b[1] - a[1], b[0] - a[0]) * 180 / Math.PI;
  return line([a, b], 4.5, c) + line([at(b, g + 145, 11), b, at(b, g - 145, 11)], 4.5, c);
};
const out = (name, s) => writeFileSync(new URL(`../src/media/${name}.svg`, import.meta.url),
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 260 190" fill="none" stroke-linecap="round" stroke-linejoin="round">${s}</svg>\n`);

/* ---------- Matte ---------- */
const bird = o => fig({ hip: [116, 121], torso: -8, near: { arm: [90, 90], leg: [90, 178, 178] }, far: { arm: [90, 90], leg: [90, 178, 178] }, ...o });
out('birddog-1', mat(54, 204) + bird({}));
out('birddog-2', mat(54, 204) + bird({ near: { arm: [90, 90], leg: [176, 176, 110] }, far: { arm: [-6, -6], leg: [90, 178, 178] } }));
out('birddog-x', mat(54, 204) + bird({ bend: 9, mark: 1, near: { arm: [90, 90], leg: [212, 215, 140] }, far: { arm: [-25, -25], leg: [90, 178, 178] } }) + arrow([44, 122], [44, 92]));
const plank = o => fig({ hip: [114, 138], torso: -10, near: { arm: [90, 0], leg: [171, 171, 95] }, ...o });
out('plank-1', mat(14, 220) + plank({ hip: [116, 138] }));
out('plank-x', mat(14, 220) + plank({ hip: [114, 153], torso: -24, bend: 5, mark: 1, near: { arm: [90, 0], leg: [177, 177, 95] } }) + arrow([112, 108], [112, 132]));
const bridge = o => fig({ hip: [122, 155], torso: 180, near: { arm: [8, 3], leg: [-52, 70, 0] }, ...o });
out('bridge-1', mat(20, 210) + bridge({}));
out('bridge-2', mat(20, 210) + bridge({ hip: [119, 128], torso: 152, head: 180, near: { arm: [25, 0], leg: [-20, 88, 0] } }));
out('bridge-x', mat(20, 210) + bridge({ hip: [119, 114], torso: 140, bend: 8, mark: 1, head: 180, near: { arm: [42, 0], leg: [-5, 92, 0] } }) + arrow([100, 88], [100, 62]));
const bug = o => fig({ hip: [138, 155], torso: 180, near: { arm: [-90, -90], leg: [-90, 0, -80] }, far: { arm: [-90, -90], leg: [-90, 0, -80] }, ...o });
out('deadbug-1', mat(20, 215) + bug({}));
out('deadbug-2', mat(20, 240) + bug({ near: { arm: [-90, -90], leg: [-90, 0, -80] }, far: { arm: [-160, -165], leg: [-12, -6, -80] } }));
out('deadbug-x', mat(20, 240) + bug({ bend: 9, mark: 1, near: { arm: [-160, -165], leg: [-90, 0, -80] }, far: { arm: [-90, -90], leg: [-4, 3, -80] } }) + arrow([109, 112], [109, 90]));

/* ---------- Geräte, sitzend ---------- */
const seat = (x, y) => pad([x - 18, y + 20], [x + 34, y + 20]) + line([[x + 8, y + 27], [x + 8, 172]], 7);
const rest = (x, y, ang = -95) => { const a = at([x - 22, y + 8], ang, 0), b = at(a, ang, 72); return pad(a, b); };
const sit = { leg: [0, 88, 0] };
out('rueckenmaschine-1', floor() + seat(110, 108) + stack(20) + line([[46, 80], [120, 66]], 4) + pad([116, 48], [108, 64], 13) + fig({ hip: [110, 108], torso: -62, near: { arm: [75, -20], leg: [0, 70, 0] } }) + '');
out('rueckenmaschine-2', floor() + seat(110, 108) + stack(20) + line([[46, 80], [84, 64]], 4) + pad([83, 52], [85, 70], 13) + fig({ hip: [110, 108], torso: -97, near: { arm: [75, -20], leg: [0, 70, 0] } }));
out('rueckenmaschine-x', floor() + seat(110, 108) + stack(6) + line([[32, 96], [60, 92]], 4) + pad([54, 84], [67, 96], 13) + fig({ hip: [110, 108], torso: -138, bend: 9, mark: 1, near: { arm: [60, -10], leg: [0, 70, 0] } }) + arrow([108, 34], [72, 34]));
const cpad = pad([143, 62], [143, 92], 12) + line([[150, 82], [172, 100], [172, 172]], 7);
out('brustrudern-1', floor() + seat(106, 108) + stack(222) + cpad + line([[168, 72], [222, 90]], 4) + fig({ hip: [106, 108], torso: -78, near: { arm: [18, 8], leg: [8, 92, 0] } }));
out('brustrudern-2', floor() + seat(106, 108) + stack(222) + cpad + line([[132, 92], [222, 90]], 4) + fig({ hip: [106, 108], torso: -78, near: { arm: [128, -4], leg: [8, 92, 0] } }));
out('brustrudern-x', floor() + seat(106, 108) + stack(222) + cpad + line([[106, 86], [222, 90]], 4) + fig({ hip: [106, 108], torso: -110, bend: 6, mark: 1, near: { arm: [128, -4], leg: [8, 92, 0] } }) + arrow([128, 46], [104, 46]));
const bench = floor() + seat(112, 108) + rest(112, 108, -97);
out('hohlkreuz-x', bench + fig({ hip: [118, 108], torso: -100, bend: 11, mark: 1, near: { arm: [-28, -8], leg: sit.leg } }) + line([[158, 40], [158, 62]], 6) + arrow([66, 84], [88, 84]));
out('schulter-x', bench + fig({ hip: [118, 108], torso: -100, bend: 11, mark: 1, near: { arm: [-50, -92], leg: sit.leg } }) + arrow([66, 84], [88, 84]));
out('latzug-x', floor() + seat(120, 108) + stack(226, 60) + line([[150, 12], [239, 12], [239, 60]], 4) + line([[150, 12], [126, 54]], 3) + fig({ hip: [120, 108], torso: -142, bend: 8, mark: 1, near: { arm: [-35, -30], leg: sit.leg } }) + pad([146, 92], [158, 92], 8) + arrow([100, 32], [62, 40]));
out('beine-x', bench + fig({ hip: [122, 94], torso: -112, bend: 4, mark: 1, near: { arm: [70, 60], leg: [8, 20, -60] } }) + arrow([134, 126], [134, 106]));
/* ---------- Geräte, sonst ---------- */
out('beinpresse-x', floor() + line([[60, 172], [100, 146]], 7) + pad([20, 78], [72, 146]) + line([[100, 146], [232, 60]], 5) + pad([176, 36], [212, 92], 10)
  + fig({ hip: [98, 124], torso: -139, bend: -11, mark: 1, near: { arm: [60, 40], leg: [-80, 8, -55] } }) + arrow([86, 158], [100, 140]));
out('strecker-x', floor() + line([[60, 172], [150, 172], [120, 124]], 7) + pad([112, 106], [134, 122], 13) + pad([44, 138], [56, 150], 11)
  + fig({ hip: [116, 92], torso: -98, bend: 10, mark: 1, near: { arm: [50, -70], leg: [137, 137, 70] } }) + arrow([110, 14], [78, 22]));
out('kabelrudern-x', floor() + pad([60, 138], [120, 138]) + line([[90, 145], [90, 172]], 7) + stack(226, 60) + pad([182, 110], [192, 146], 8) + line([[172, 96], [226, 100]], 3)
  + fig({ hip: [92, 118], torso: -58, bend: -12, mark: 1, head: -25, near: { arm: [22, 10], leg: [-4, 18, -70] } }) + arrow([60, 58], [80, 76]));
out('kniebeuge-x', floor() + pad([20, 130], [78, 130]) + line([[30, 138], [30, 172]], 6) + line([[68, 138], [68, 172]], 6)
  + fig({ hip: [92, 106], torso: -30, bend: -13, mark: 1, head: 10, near: { arm: [80, 10], leg: [22, 112, 0] } }) + `<rect x="166" y="112" width="12" height="26" rx="3" fill="${PAD}" stroke="${INK}" stroke-width="3"/>` + arrow([92, 48], [108, 66]));
out('schraegbank-x', floor() + pad([40, 92], [112, 138]) + pad([112, 138], [140, 138]) + line([[76, 122], [76, 172]], 7) + line([[126, 144], [126, 172]], 7)
  + fig({ hip: [122, 102], torso: -158, bend: 10, mark: 1, near: { arm: [-100, -88], leg: [22, 95, 0] } }) + pad([54, 24], [74, 24], 10) + arrow([126, 132], [126, 114]));
/* Pallof Press: von oben, weil es ums Nicht-Verdrehen geht */
const top = (arms, rot = 0, red = '') => `<g transform="rotate(${rot} 130 112)">` + tube('M96 112L164 112', 26) + `<circle cx="130" cy="112" r="15" fill="#fff" stroke="${INK}" stroke-width="3"/>` + arms + red + '</g>';
const cable = p => `<rect x="10" y="${p[1] - 22}" width="26" height="44" rx="3" fill="${PAD}" stroke="${INK}" stroke-width="3"/>` + line([[36, p[1]], p], 3);
out('pallof-1', cable([130, 82]) + top(tube('M97 108L104 84L128 82', 8) + tube('M163 108L156 84L132 82', 8)));
out('pallof-2', cable([130, 36]) + top(tube('M98 104L128 38', 8) + tube('M162 104L132 38', 8)));
out('pallof-x', cable([84, 50]) + top(tube('M98 104L128 38', 8) + tube('M162 104L132 38', 8), -38, `<path d="M98 112L114 112M146 112L162 112" stroke="${RED}" stroke-width="7"/>`) + `<path d="M196 92A70 70 0 0 0 150 44" stroke="${RED}" stroke-width="4.5"/>` + arrow([160, 47], [148, 43]));
