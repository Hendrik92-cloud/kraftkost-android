/* Die Bilder sind fest in die App eingebettet (?inline): Nachgeladene Bilddateien zeigte das Handy nach einem stillen Update nicht an.
   Bilder und „Achtung“-Hinweise zu den Übungen, außerdem welche Übungen ohne Geräte zu Hause gehen.
   Zuordnung über den Namen, damit auch später erstellte Trainingspläne die Bilder bekommen. */
const files = import.meta.glob('./media/*.webp', { eager: true, query: '?inline', import: 'default' });
const url = n => files[`./media/${n}.webp`] || '';

/* re: passt auf den Übungsnamen · img: Bildpaar · cap: Beschriftung · bad: Fehlerbild + Text · warn: [falsch, besser] */
const EX = [
  { re: /beinpresse/, img: 'beinpresse', cap: ['Start: Knie gebeugt', 'Beine fast gestreckt'], bad: ['beinpresse-x', 'Po hebt ab, unterer Rücken wird rund'],
    warn: [['Zu tief runter, der Po löst sich vom Polster', 'Nur so tief, wie der untere Rücken fest anliegt'], ['Knie fallen nach innen', 'Knie zeigen in Richtung der Fußspitzen'], ['Knie oben ganz durchdrücken', 'Einen Hauch gebeugt lassen']] },
  { re: /rudern.*(brustpolster|brustgest|maschine)|brustgestützt.*rudern/, img: 'brustrudern', cap: ['Start: Arme lang', 'Griffe am Körper'], bad: ['brustrudern-x', 'Brust löst sich, Oberkörper kippt nach hinten'],
    warn: [['Brust löst sich vom Polster', 'Brust bleibt immer am Polster, sonst weniger Gewicht'], ['Schultern ziehen hoch', 'Schultern tief, Ellbogen nach hinten'], ['Gewicht zurückschnellen lassen', 'Langsam nach vorne lassen']] },
  { re: /rudern.*(kabel|sitzend)|kabelrudern/, img: 'kabelrudern', cap: ['Start: Arme lang', 'Griff am Bauch'], bad: ['kabelrudern-x', 'Runder Rücken beim Nachgeben'],
    warn: [['Rücken wird vorne rund', 'Brust raus, nur die Arme gehen nach vorne'], ['Mit dem Oberkörper schaukeln', 'Oberkörper bleibt aufrecht stehen'], ['Schultern hochziehen', 'Schulterblätter nach hinten unten ziehen']] },
  { re: /schrägbank/, img: 'schraegbank', cap: ['Start: neben der Brust', 'Arme fast gestreckt'], bad: ['schraegbank-x', 'Hohlkreuz, der Po hebt von der Bank ab'],
    warn: [['Hohlkreuz, der Po hebt ab', 'Füße fest am Boden, Po und Rücken bleiben auf der Bank'], ['Hanteln fallen lassen', 'Langsam neben die Brust senken'], ['Bank zu steil', 'Etwa 30 Grad reichen']] },
  { re: /brustpresse|brustdrücken/, img: 'brustpresse', cap: ['Start: Hände an der Brust', 'Arme fast gestreckt'], bad: ['hohlkreuz-x', 'Hohlkreuz, der Rücken löst sich von der Lehne'],
    warn: [['Hohlkreuz beim Drücken', 'Rücken bleibt an der Lehne, sonst weniger Gewicht'], ['Schultern ziehen zu den Ohren', 'Schultern tief und hinten lassen'], ['Griffe zu hoch', 'Sitz so einstellen, dass sie auf Brustmitte sind']] },
  { re: /latzug|latziehen|lat-zug/, img: 'latzug', cap: ['Start: Arme lang', 'Stange zur oberen Brust'], bad: ['latzug-x', 'Weit zurücklehnen und mit Schwung ziehen'],
    warn: [['Mit Schwung nach hinten lehnen', 'Oberkörper bleibt fast senkrecht, sonst weniger Gewicht'], ['Stange hinter den Nacken ziehen', 'Immer vor dem Kopf zur oberen Brust'], ['Schultern hochgezogen starten', 'Erst Schultern runter, dann ziehen']] },
  { re: /rückenstrecker.*maschine/, img: 'rueckenmaschine', cap: ['Start: leicht nach vorne', 'Aufrecht, dann stoppen'], bad: ['rueckenmaschine-x', 'Zu weit nach hinten überstreckt'],
    warn: [['Weit nach hinten überstrecken', 'Aufrecht ist Schluss'], ['Zu viel Gewicht und Schwung', 'Leicht anfangen, 2 Sekunden hin, 2 zurück'], ['Vorne zusammensacken', 'Rücken auch vorne gerade halten']] },
  { re: /rückenstrecker|hyperextension/, img: 'strecker', cap: ['Unten: aus der Hüfte beugen', 'Oben: gerade Linie'], bad: ['strecker-x', 'Oben ins Hohlkreuz überstreckt'],
    warn: [['Oben ins Hohlkreuz gehen', 'Stopp, sobald der Körper eine gerade Linie ist'], ['Mit Schwung hochkommen', 'Langsam, oben 1 Sekunde halten'], ['Rücken unten rund hängen lassen', 'Nur so tief, wie der Rücken gerade bleibt']] },
  { re: /vierfüßler|bird.?dog/, home: 1, img: 'birddog', cap: ['Start: Rücken gerade', 'Arm und Gegenbein lang'], bad: ['birddog-x', 'Bein zu hoch, der Rücken hängt durch'],
    warn: [['Bein zu hoch, es entsteht ein Hohlkreuz', 'Bein nur bis auf Rückenhöhe'], ['Becken kippt zur Seite', 'Bauch anspannen, Hüfte bleibt gerade'], ['Kopf in den Nacken', 'Blick zum Boden']] },
  { re: /unterarmstütz|plank/, home: 1, img: 'plank', single: 1, cap: ['Gerade Linie von Kopf bis Fersen'], bad: ['plank-x', 'Hüfte hängt durch'],
    warn: [['Hüfte hängt durch', 'Bauch und Po fest anspannen'], ['Po ragt nach oben', 'Schultern, Hüfte und Fersen auf einer Linie'], ['Zu lange halten', 'Aufhören, sobald die Hüfte sinkt']] },
  { re: /hüftheben|glute bridge|beckenheben/, home: 1, img: 'bridge', cap: ['Start: Po am Boden', 'Knie, Hüfte, Schultern eine Linie'], bad: ['bridge-x', 'Zu hoch, der Rücken macht ein Hohlkreuz'],
    warn: [['Oben ins Hohlkreuz drücken', 'Nur bis zur geraden Linie, Po anspannen'], ['Mit Schwung arbeiten', 'Langsam hoch, oben 2 Sekunden halten'], ['Füße zu weit weg', 'Fersen etwa eine Handbreit vor den Po']] },
  { re: /toter käfer|dead.?bug/, home: 1, img: 'deadbug', cap: ['Start: Rücken liegt flach', 'Arm und Gegenbein senken'], bad: ['deadbug-x', 'Der untere Rücken hebt von der Matte ab'],
    warn: [['Der untere Rücken hebt ab', 'Rücken in die Matte drücken, Bein nur so tief, wie er unten bleibt'], ['Zu schnell arbeiten', 'Etwa 3 Sekunden pro Bewegung'], ['Luft anhalten', 'Beim Senken ausatmen']] },
  { re: /beinbeuger/, img: 'beinbeuger', cap: ['Start: Beine lang', 'Fersen nach hinten unten'], bad: ['beine-x', 'Po hebt vom Sitz ab'],
    warn: [['Hüfte hebt vom Sitz ab', 'Oberschenkelpolster fest, Rücken an die Lehne'], ['Gewicht zurückschnellen lassen', 'Doppelt so langsam zurück wie hin'], ['Knie neben der Drehachse', 'Knie genau auf Höhe der Drehachse einstellen']] },
  { re: /beinstrecker/, img: 'beinstrecker', cap: ['Start: Knie gebeugt', 'Beine gestreckt'], bad: ['beine-x', 'Po hebt vom Sitz ab'],
    warn: [['Po hebt vom Sitz ab', 'An den Griffen festhalten, sonst weniger Gewicht'], ['Gewicht fallen lassen', 'Langsam ablassen'], ['Mit Schwung hochreißen', 'Ruhig strecken, oben kurz halten']] },
  { re: /schulterdrücken|schulterpresse/, img: 'schulter', cap: ['Start: Griffe auf Schulterhöhe', 'Arme fast gestreckt'], bad: ['schulter-x', 'Hohlkreuz, der Rücken löst sich von der Lehne'],
    warn: [['Hohlkreuz beim Drücken', 'Bauch anspannen, Rücken an der Lehne lassen'], ['Zu schwer, mit Schwung', 'Gewicht runter, gleichmäßig drücken'], ['Schultern ziehen zu den Ohren', 'Nacken lang lassen']] },
  { re: /seitheben/, img: 'seitheben', cap: ['Start: Arme neben dem Körper', 'Arme auf Schulterhöhe'], bad: ['seitheben-x', 'Schultern zu den Ohren, Arme zu hoch'],
    warn: [['Schultern ziehen zu den Ohren', 'Nacken lang, nur bis auf Schulterhöhe heben'], ['Mit Schwung aus dem Rücken', 'Leichtere Hanteln, Oberkörper bleibt ruhig'], ['Arme fallen lassen', 'Langsam absenken']] },
  { re: /trizeps/, img: 'trizeps', cap: ['Start: Unterarme waagerecht', 'Arme gestreckt'], bad: ['trizeps-x', 'Oberkörper kippt vor, der Rücken wird rund'],
    warn: [['Mit dem Oberkörper nachdrücken', 'Aufrecht stehen, Bauch fest, sonst weniger Gewicht'], ['Ellbogen wandern nach vorne', 'Ellbogen bleiben am Körper'], ['Stange hochschnellen lassen', 'Langsam zurück, bis die Unterarme waagerecht sind']] },
  { re: /bizeps/, img: 'bizeps', cap: ['Start: Arme lang', 'Hanteln vor der Schulter'], bad: ['bizeps-x', 'Mit Schwung, der Rücken löst sich von der Lehne'],
    warn: [['Schwung holen, Hohlkreuz', 'Rücken bleibt an der Lehne, sonst weniger Gewicht'], ['Ellbogen gehen nach vorne', 'Oberarme bleiben neben dem Körper'], ['Hanteln fallen lassen', 'Doppelt so langsam runter wie hoch']] },
  { re: /face.?pull|zug zum gesicht/, img: 'facepull', cap: ['Start: Arme lang', 'Seil neben die Ohren'], bad: ['facepull-x', 'Oberkörper lehnt sich nach hinten'],
    warn: [['Nach hinten lehnen', 'Aufrecht stehen, Bauch fest, sonst weniger Gewicht'], ['Ellbogen hängen nach unten', 'Ellbogen bleiben etwa auf Schulterhöhe'], ['Schultern hochziehen', 'Schulterblätter nach hinten zusammen']] },
  { re: /pallof|kabelzug seitlich/, img: 'pallof', cap: ['Start: Griff vor der Brust', 'Arme gerade nach vorne'], bad: ['pallof-x', 'Oberkörper dreht sich zum Gerät'],
    warn: [['Oberkörper dreht sich mit dem Zug mit', 'Schultern bleiben gerade, Bauch fest'], ['Zu viel Gewicht', 'So leicht, dass nichts verdreht'], ['Knie durchgestreckt', 'Knie leicht gebeugt, fester Stand']] },
  { re: /kniebeuge.*(bank|box|hantel)|goblet/, img: 'kniebeuge', cap: ['Start: aufrecht stehen', 'Bank nur kurz berühren'], bad: ['kniebeuge-x', 'Runder Rücken, Oberkörper kippt nach vorne'],
    warn: [['Rücken wird rund', 'Brust raus, Blick geradeaus, Po nach hinten'], ['Auf die Bank plumpsen', 'Langsam absetzen und gleich wieder hoch'], ['Fersen heben ab', 'Gewicht auf den ganzen Fuß, aus den Fersen drücken']] }
];
const infoOf = name => EX.find(e => e.re.test(String(name).toLowerCase()));

/** Bilder und Achtung-Hinweise, oder null, wenn es zur Übung keine gibt. */
export function exMedia(name) {
  const e = infoOf(name); if (!e) return null;
  const n = e.single ? ['1'] : ['1', '2'];
  return { pics: n.map((k, i) => ({ src: url(`${e.img}-${k}`), cap: e.cap[i] })), bad: { src: url(e.bad[0]), cap: e.bad[1] }, warn: e.warn };
}
/** Übung für zu Hause? Eigene Wahl geht vor, sonst gelten reine Mattenübungen als Heimübung. */
export const isHome = x => x.home ?? !!infoOf(x.name)?.home;

/** Belastet gezielt den unteren Rücken und braucht danach einen Tag Pause. */
export const isLowBack = x => /rückenstrecker|hyperextension/i.test(x.name);
