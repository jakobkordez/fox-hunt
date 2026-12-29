// Slovenian. The keys are the English texts, word for word as in index.html (with its tags) or in the code; `npm test` says
// which are missing or left over. See src/i18n.js.
//
// A counted word has four forms, {n:lisica|lisici|lisice|lisic}: for 1, 2, 3 and 4, and the rest; 101 goes like 1.
// The player is "ti", and nothing may say whether he or she: "Lisica je najdena", never "Našel si lisico".
//
// Words of the sport, and where they come from.
//   ZRS = the ARG rules of Zveza radioamaterjev Slovenije, https://arg.hamradio.si/argprav.htm, and that site's calendar and results
//   OZS = Orientacijska zveza Slovenije, https://www.orientacijska-zveza.si/orientacijski-tek, and its Glasilo OZS 2/2024 and 1/2021
//   (own) = no Slovenian source found: chosen here, for a native speaker to judge
//
//   ARDF                  ARG, amatersko radiogoniometriranje (ZRS); popularly "lov na lisico" (svet24.si on the club in Posavje)
//   fox, transmitter      lisica (the same reports), skriti oddajnik (ZRS)
//   receiver              sprejemnik (ZRS, beside "radiogoniometer")
//   finish beacon         radijski svetilnik (ZRS), here mostly just "svetilnik"
//   corridor, flag        ciljni koridor, zastavica (ZRS: "prizma (zastavica)"); tapes: trakovi (own)
//   stand, stake          stojalo, količek (own): what holds the registering device in Sprint and in Foxoring
//   start, finish         start, cilj (ZRS; OZS writes "štart")
//   time limit            časovna omejitev (ZRS)
//   Sprint                Sprint (ZRS: "Sprint ARG tekmovanje"; OZS has both "šprint" and "sprint")
//   Foxoring              Foxoring (ZRS: "Odprto Foxoring tekmovanje" in the calendars of 2026 and 2027)
//   Classic               Klasika (own: ZRS only says "KV" and "UKV prvenstvo")
//   80 m, 2 m             80 m, 2 m; the ZRS calls them KV and UKV, 3,5 MHz and 144 MHz; band: frekvenčno območje (ZRS)
//   bearing               smer; to take and draw one: določiti, vrisati smer (own)
//   quiet spot            tiha točka (own); the word of the trade, null, stands once in How to play: minimum (own; it is what the pattern's lowest point is called in Slovenian texts on antennas)
//   sense                 not said: (glasneje, če je) spredaj ali zadaj, gumba miške (own)
//   gain, attenuator      ojačenje, slabilnik (own)
//   pitch tone            dodatni ton (own)
//   Assisted, Realistic   s pomočjo, realistično (own); test mode: testni način (own)
//   stamina               energija (own)
//   course                proga (OZS)
//   contour, boulder      plastnica, balvan (OZS)
//   thicket, marsh, pool, hollow, ford, hunting stand, north lines    goščava, močvirje, mlaka, kotanja, brod, lovska preža, severnice (own: OZS has no list of symbols online)

const words = {
  // ── the page before the game is there ──
  'Fox Hunt: ARDF radio direction finding browser game': 'Lov na lisico: igra o radiogoniometriranju (ARG) v brskalniku',
  'Fox Hunt': 'Lov na lisico',
  'Find five hidden transmitters by ear and map': 'Po sluhu in s karto poišči pet skritih oddajnikov',
  'Find {n} weak transmitters by map and ear': 'S karto in po sluhu poišči {n} {n:šibek oddajnik|šibka oddajnika|šibke oddajnike|šibkih oddajnikov}',
  'Fetching the game': 'Nalaganje igre',
  'The game could not be loaded. Check the connection and reload the page.': 'Igre ni bilo mogoče naložiti. Preveri povezavo in znova naloži stran.',
  'ardf/': 'sl/ardf/',

  // ── the points of the compass, on the compass, beside the degrees and at the map's north arrow. The international letters, as compasses
  // are sold with: with the Slovenian ones S would be north here and south on them. For those: 'S SV V JV J JZ Z SZ' ──
  'N NE E SE S SW W NW': 'N NE E SE S SW W NW',

  // ── names ──
  'Sprint': 'Sprint',
  'Classic': 'Klasika',
  'Foxoring': 'Foxoring',
  'Assisted': 'S pomočjo',
  'Realistic': 'Realistično',
  'First lesson': 'Prva lekcija',
  'New here? <span>Ten minutes, step by step.</span>': 'Prvič tu? <span>Deset minut po korakih.</span>',
  'Beacon': 'Svetilnik',
  'Fox {n}': 'Lisica {n}',
  'START': 'START',
  'FINISH': 'CILJ',

  // ── keys and buttons ──
  'Space': 'Preslednica',
  'Mouse': 'Miška',
  'Left mouse': 'Levi gumb',
  'Right mouse': 'Desni gumb',
  'Wheel': 'Kolesce',

  // ── the HUD: the list of keys ──
  'forward / back': 'naprej / nazaj',
  'step sideways': 'korak vstran',
  'hold to sprint': 'pridrži za šprint',
  'turn': 'obračanje',
  'loud if fox ahead': 'glasno: spredaj',
  'loud if behind': 'glasno: zadaj',
  'quieter / louder': 'tišje / glasneje',
  'foxes / beacon': 'lisice / svetilnik',
  'draw, undo, rub out': 'vriši, razveljavi, briši',
  'draw, undo, number': 'vriši, razveljavi, št.',
  'big map': 'velika karta',
  'pause, all keys': 'premor, vse tipke',
  'show / hide this': 'pokaži / skrij',

  // ── the HUD: the receiver and the rest ──
  'On air': 'Oddaja',
  'Signal': 'Signal',
  'Gain': 'Ojač.',
  'Att.': 'Slab.',
  'Stamina': 'Energija',
  'foxes': 'lisice',
  'finish beacon': 'ciljni svetilnik',
  'continuous': 'ves čas',
  'No fox in range': 'Nobene v dosegu',
  'Fox {n} · {code}': 'Lisica {n} · {code}',
  'Beacon · MO': 'Svetilnik · MO',
  'Loud if ahead': 'Glasno, če je spredaj',
  'Loud if behind': 'Glasno, če je zadaj',
  'Pitch tone': 'Dodatni ton',
  'Test run · does not count': 'Testni tek · ne šteje',

  // ── messages in a run ──
  '5 minutes left': 'Še 5 minut',
  '1 minute left': 'Še 1 minuta',
  'Over the time limit · this run no longer counts': 'Čas je potekel · ta tek ne šteje več',
  'No fox heard here · turn the receiver up, or go to a circle': 'Tu ni slišati lisice · povečaj ojačenje ali teci do kroga',
  'Fox found': 'Lisica je najdena',
  'Fox {n} ({code}) found': 'Lisica {n} ({code}) je najdena',
  ' · the beacon comes last: register it again': ' · svetilnik mora biti zadnji: tam se registriraj znova',
  'Beacon registered · follow the tapes to the finish line': 'Registracija je uspela · sledi trakovom do ciljne črte',
  'First the beacon: register at its flag, then run between the tapes to the finish line': 'Najprej svetilnik: registriraj se pri zastavici, nato teci med trakovoma do ciljne črte',
  'Wrong way: the corridor is run from the beacon to the finish line. Register at the beacon again': 'Napačna smer: po koridorju se teče od svetilnika do ciljne črte. Znova se registriraj pri svetilniku',
  'The finish line counts only from the corridor: go in at the beacon and run between the tapes': 'Cilj šteje samo, če pritečeš po koridorju: vstopi pri svetilniku in teci med trakovoma',
  'Run between the tapes to the two posts at the end': 'Teci med trakovoma do dveh drogov na koncu',
  'The tapes may not be crossed: go round them': 'Čez trakove se ne sme: pojdi okoli njih',
  'You are getting tired. Let go of Shift: a steady run on the flat gives your breath back.': 'Moči ti pojemajo. Spusti tipko Shift: pri enakomernem teku po ravnem spet prideš do sape.',
  'Out of breath: you can only walk until you recover. Standing still is quickest.': 'Zmanjkalo ti je sape: dokler si ne opomoreš, lahko samo hodiš. Najhitreje si opomoreš, če stojiš.',
  'The finish ends your run · {n} {n:fox|foxes} left': 'Na cilju se tek konča · {n:manjka|manjkata|manjkajo|manjka} še {n} {n:lisica|lisici|lisice|lisic}',
  'Click to look around': 'Klikni za obračanje z miško',
  'Map closed · click to look around': 'Karta je zaprta · klikni za obračanje z miško',
  'Volume {n}%': 'Glasnost {n} %',
  'No lines to rub out': 'Ni črt za brisanje',
  'Last line: no number': 'Zadnja črta: brez številke',
  'Last line: fox {n}': 'Zadnja črta: lisica {n}',
  'Receiver: ferrite rod': 'Sprejemnik: feritna antena',
  'Receiver: loop': 'Sprejemnik: okvirna antena',
  'Pitch tone on: the higher, the stronger': 'Dodatni ton: čim višji, tem močnejši signal',
  'Pitch tone off': 'Dodatni ton je izklopljen',
  'No new course in the lesson · Esc to leave it': 'V lekciji ni nove proge · Esc za izhod',
  'The lesson is always Assisted': 'Lekcija je vedno s pomočjo',

  // ── the questions, in a race and over a menu ──
  'End this run and start a new course?': 'Želiš končati ta tek in začeti novo progo?',
  'End this run and start this course again?': 'Želiš končati ta tek in ponoviti to progo?',
  'End this run and go to the menu?': 'Želiš končati ta tek in oditi v meni?',
  'End this run and open the first lesson?': 'Želiš končati ta tek in odpreti prvo lekcijo?',
  'What you have run so far will be lost.': 'Dosedanji tek bo izgubljen.',
  'This browser cannot save the run, so it will be lost.': 'Brskalnik teka ne more shraniti, zato bo izgubljen.',
  'End this run': 'Končaj tek',
  'Keep this run': 'Prekliči',
  'Switch to Assisted?': 'Želiš vklopiti pomoč?',
  'It shows the signal and where you are. This run will then count as Assisted, even if you switch back.': 'Pokaže signal in tvoj položaj. Ta tek bo potem štel kot tek s pomočjo, tudi če jo spet izklopiš.',
  'Switch to Assisted': 'Vklopi pomoč',
  'Stay in Realistic': 'Ostani pri realističnem',
  'Enter': 'Enter',

  // ── words on the map ──
  'contours {step} m · north lines {north} m': 'plastnice {step} m · severnice {north} m',
  'not found': 'ni najdena',
  'Del or Backspace: rub out a line': 'Del ali Backspace: brisanje črt',
  'Click, Tab or Esc closes the big map': 'Klik, Tab ali Esc zapre veliko karto',
  'No lines left · Esc closes': 'Ni več črt · Esc zapre',
  'Click to rub out the broken line · Esc closes': 'Klik izbriše črtkano črto · Esc zapre',
  'Click a line to rub it out · Esc closes': 'Klikni črto, da jo izbrišeš · Esc zapre',
  'Right-click rubs out the broken line · click places yours · Esc cancels': 'Desni klik izbriše črtkano črto · levi vriše tvojo · Esc prekliče',
  'Right-click rubs out the broken line': 'Desni klik izbriše črtkano črto',
  '{who}: click where you are · {name} again takes it off · Esc cancels': '{who}: klikni svoj položaj · še enkrat {name}: odstrani oznako · Esc prekliče',
  '{who}: click where you are': '{who}: klikni svoj položaj',
  'Click where you are · 1 to {n} or B: whom the line is for · right-click a line to rub it out · Esc cancels': 'Klikni svoj položaj · 1 do {n} ali B: oznaka črte · desni klik na črto jo izbriše · Esc prekliče',
  'Click where you are · 1 to {n} or B: whom it is for · Esc cancels': 'Klikni svoj položaj · 1 do {n} ali B: oznaka črte · Esc prekliče',
  'Click where you are · Esc cancels': 'Klikni svoj položaj · Esc prekliče',

  // ── the menu ──
  'What is ARDF?': 'Kaj je ARG?',
  'Language': 'Jezik',
  'Course number': 'Številka proge',
  'Random': 'Naključna',
  'The same number gives the same forest. Send it to a friend, or paste a link here.': 'Ista številka da isti gozd. Pošlji jo prijatelju ali sem prilepi povezavo.',
  'New course': 'Nova proga',
  'A course number, or a link to a course': 'Številka proge ali povezava do proge',
  'Another number: another forest, another course': 'Druga številka: drug gozd, druga proga',
  'Type a course number up to 4294967295, or paste a link to a course.': 'Vpiši številko proge do 4294967295 ali prilepi povezavo do proge.',
  'Format': 'Disciplina',
  '5 foxes, 60 s each in turn': '5 lisic, izmenično po 60 s',
  'Some 4 km, 45 to 65 min': 'Okoli 4 km, 45 do 65 min',
  '5 foxes, 12 s each in turn': '5 lisic, izmenično po 12 s',
  'Some 1.6 km, 20 to 30 min': 'Okoli 1,6 km, 20 do 30 min',
  '8 weak foxes, all at once': '8 šibkih lisic, vse hkrati',
  'Some 3.4 km, 40 to 50 min': 'Okoli 3,4 km, 40 do 50 min',
  'Radio band': 'Frekvenčno območje',
  'Turn for the quiet spot': 'Išči najtišjo smer',
  'Swing for the loudest': 'Išči najglasnejšo smer',
  'Easier: the direction is true': 'Lažje: smer je točna',
  'Harder: reflections mislead': 'Težje: odboji zavajajo',
  'Mode': 'Način',
  'Shows the signal and where you are': 'Kaže signal in tvoj položaj',
  'Map, compass and ears, as in a race': 'Karta, kompas in sluh, kot na tekmi',
  'Start': 'Začni',
  'Start the lesson': 'Začni lekcijo',
  'Find one fox, step by step': 'Korak za korakom do prve lisice',
  'About ten minutes on a small course of its own, with three foxes. The plate at the top of the screen says what to do, and goes on when you have done it. There is no time limit, and nothing you do can spoil it.':
    'Okoli deset minut na posebni majhni progi s tremi lisicami. Okence na vrhu zaslona pove, kaj moraš narediti, in te nato pelje na naslednji korak. Časovne omejitve ni in ničesar ne moreš pokvariti.',
  'Wear headphones: you find a fox by listening.': 'Uporabi slušalke: lisico najdeš po sluhu.',
  'Back to the menu': 'Nazaj v meni',
  'Back to your run': 'Nazaj k teku',
  'Back to that run': 'Nazaj k teku',
  'A run is waiting on course {seed} ({format}, {band}): {time} run, {found} {n:fox|foxes} found. Starting another ends it.':
    'Na progi {seed} ({format}, {band}) te čaka tek: čas {time}, najdene lisice: {found}. Če začneš drugega, se ta konča.',
  'no': '0',
  'Test mode is on: this run will not count.': 'Testni način: ta tek ne bo štel.',
  'Turn off': 'Izklopi',

  // ── before the start ──
  'Your map': 'Tvoja karta',
  'Map of the course: show it big, or small again': 'Karta proge: povečaj ali pomanjšaj',
  'Course {seed}': 'Proga {seed}',
  'Shortest route': 'Najkrajša pot',
  'about {km} km': 'okoli {km} km',
  'Time limit': 'Časovna omejitev',
  '{min} min': '{min} min',
  'Foxes': 'Lisice',
  'Your best': 'Tvoj najboljši tek',
  '{found} of {all} in {time}': '{found} od {all} v {time}',
  'none yet': 'še ni teka',
  'Start the clock': 'Začni tek',
  '2.5 or 5': '2,5 ali 5',

  // ── the loading screen ──
  'Setting the course': 'Postavljanje proge',
  'Painting bark and leaves': 'Barvanje lubja in listja',
  'Growing the trees': 'Sajenje dreves',
  'Laying the ground': 'Oblikovanje terena',
  'Hiding the foxes': 'Skrivanje lisic',
  'Letting in the light: ': 'Osvetljevanje gozda: ',
  'Letting in the light…': 'Osvetljevanje gozda …',
  '{built} of {all}': '{built} od {all}',

  // ── a pause ──
  'Paused': 'Premor',
  'Resume': 'Nadaljuj',
  '{found} of {all} foxes found': 'Najdene lisice: {found} od {all}',
  'course {seed}': 'proga {seed}',
  'If you resume in Assisted, this run will count as Assisted.': 'Če nadaljuješ s pomočjo, bo ta tek štel kot tek s pomočjo.',
  'Part of this run was in Assisted, so it counts as Assisted.': 'Del tega teka je bil s pomočjo, zato šteje kot tek s pomočjo.',
  'Test mode was on during this run, so it will not count.': 'Med tem tekom je bil vklopljen testni način, zato ne bo štel.',
  'Start this course again': 'Ponovi to progo',
  'Leave the lesson': 'Zapusti lekcijo',

  // ── the result ──
  'Finished': 'Na cilju',
  'All foxes found': 'Vse lisice najdene',
  'Over the time limit': 'Čas je potekel',
  'Not classified': 'Brez uvrstitve',
  ' · test run': ' · testni tek',
  'foxes found': 'najdene lisice',
  'of {limit}:00': 'od {limit}:00',
  'A run over the time limit does not count.': 'Tek čez časovno omejitev ne šteje.',
  'No fox found: a run without one is not classified.': 'Nobena lisica ni najdena, zato tek ni uvrščen.',
  'Test mode was on during this run, so it does not count.': 'Med tem tekom je bil vklopljen testni način, zato ne šteje.',
  ' on {band}': ', {band}',
  'This is your first {mode} result on this course{band}.': 'To je tvoj prvi rezultat na tej progi ({mode}{band}).',
  'New {mode} best on this course{band}. It was {found} of {all} in {time}.': 'Nov rekord na tej progi ({mode}{band})! Prejšnji: {found} od {all} v {time}.',
  'Your {mode} best on this course{band}: {found} of {all} in {time}.': 'Tvoj rekord na tej progi ({mode}{band}): {found} od {all} v {time}.',
  'Finish': 'Cilj',
  '1st': '1.',
  '2nd': '2.',
  '3rd': '3.',
  '4th': '4.',
  '5th': '5.',
  '6th': '6.',
  '7th': '7.',
  '8th': '8.',
  'Your route': 'Tvoja pot',
  'Your route <span id="routeLength" class="quiet"></span>': 'Tvoja pot <span id="routeLength" class="quiet"></span>',
  'Click the map or press Tab for the big one': 'Klikni karto ali pritisni Tab za veliko',
  'Map with your route: show it big, or small again': 'Karta s tvojo potjo: povečaj ali spet pomanjšaj',
  'At a steady run, for someone who knows where the foxes are': 'Pri enakomernem teku in za nekoga, ki ve, kje so lisice',
  'Quickest way: working it out…': 'Najhitrejša pot: računam …',
  'Quickest way': 'Najhitrejša pot',
  'Quickest way from here': 'Najhitrejša pot od tod',
  '{way}: about {time}': '{way}: okoli {time}',
  '{n:fox|foxes} {order}': '{n:lisica|lisici|lisice|lisice} {order}',
  'to the finish': 'do cilja',
  'The lines you drew. How far off is the angle between a line and the fox whose number it has': 'Črte, ki so vrisane na karto. Odstopanje pove, za koliko stopinj črta zgreši lisico, katere številko ima',
  'Bearings: {n}': 'Vrisane smeri: {n}',
  ' · {n} for a fox,': ' · za lisice: {n},',
  'median {angle}° off': 'mediana odstopanja {angle}°',
  '{angle}° off': 'odstopanje {angle}°',
  'Hide': 'Skrij',
  'Show': 'Pokaži',
  'Lesson done': 'Lekcija je končana',
  'You found a fox and the finish': 'Lisica in cilj sta najdena',
  'In a run you do the same for all five foxes. Find as many as you can, in any order, and reach the finish before the time limit.':
    'V pravem teku narediš enako za vseh pet lisic. Poišči jih čim več, v poljubnem vrstnem redu, in pridi na cilj, preden poteče čas.',
  'Classic in Assisted is the one to begin with: the foxes take turns of a minute, as they did here, on a much larger map. Sprint is shorter and quicker: there each fox sends for only 12 seconds at a time. What the signs on the map mean is under Map symbols, below.':
    'Za začetek je najboljša Klasika s pomočjo: lisice oddajajo po eno minuto, tako kot tukaj, karta pa je precej večja. Sprint je krajši in hitrejši: tam vsaka lisica oddaja le po 12 sekund. Kaj pomenijo znaki na karti, piše spodaj pod »Znaki na karti«.',

  // ── how to play ──
  'How to play': 'Navodila',
  'Close': 'Zapri',
  'Learn it by doing it: find one fox on a small map, step by step, in <span class="only80">about </span>ten minutes<span class="only2">, on 80&nbsp;m</span>.':
    'Najlažje se naučiš v praksi: na majhni karti korak za korakom poišči eno lisico. Traja <span class="only80">okoli </span>deset minut<span class="only2">, na 80&nbsp;m</span>.',
  'Listen': 'Poslušaj',
  '<span class="notLesson">Five hidden radio transmitters, the foxes, take turns sending Morse code, <span id="slotLabel">12</span> seconds each.</span><span class="inLesson">In a run five hidden radio transmitters, the foxes, take turns sending Morse code: 12 seconds each in Sprint, 60 in Classic.</span> Count the short beeps at the end of each call: one for fox&nbsp;1, five for fox&nbsp;5. In Classic a fox begins and ends its minute with a long tone.':
    '<span class="notLesson">Pet skritih oddajnikov, lisic, izmenično oddaja Morsejeve znake, vsak po <span id="slotLabel">12</span> sekund.</span><span class="inLesson">V pravem teku pet skritih oddajnikov, lisic, izmenično oddaja Morsejeve znake: v Sprintu vsak po 12 sekund, v Klasiki po 60.</span> Preštej kratke piske na koncu vsakega klica: eden je lisica&nbsp;1, pet jih je lisica&nbsp;5. V Klasiki lisica svojo minuto začne in konča z dolgim tonom.',
  'Go to a circle, then listen': 'Teci do kroga, nato poslušaj',
  'Eight weak transmitters, the foxes, send Morse code all the time. You hear one only from close by, some 100 m at most. Each stands somewhere in a numbered circle on the map, never quite in the middle: run to a circle by map and compass, turn the receiver up with the mouse wheel and listen.':
    'Osem šibkih oddajnikov, lisic, ves čas oddaja Morsejeve znake. Slišiš jih šele od blizu, z največ kakih 100 m. Vsaka lisica je nekje v oštevilčenem krogu na karti, nikoli čisto na sredini: s karto in kompasom teci do kroga, s kolescem miške povečaj ojačenje in poslušaj.',
  'Which fox is it?': 'Katera lisica je to?',
  'The end of the call says which fox it is: one to five short beeps for 1 to 5. After that long ones come first: one long and four short for 6, two long and three short for 7, three long and two short for 8.':
    'Konec klica pove, katera lisica je to: od enega do pet kratkih piskov za 1 do 5. Pri višjih številkah so najprej dolgi: en dolg in štirje kratki za 6, dva dolga in trije kratki za 7, trije dolgi in dva kratka za 8.',
  'Turn until the tone fades': 'Obračaj se, dokler ton ne potihne',
  'The receiver turns with you. The tone is loud with the fox to your side and nearly gone when the fox is straight ahead or straight behind. That quiet spot is what you look for. (Radio amateurs call it the null.)':
    'Sprejemnik se obrača s tabo. Ton je glasen, ko je lisica ob strani, in skoraj izgine, ko je naravnost spredaj ali naravnost zadaj. To tiho točko iščeš. (Strokovno se ji reče minimum.)',
  'Ahead or behind?': 'Spredaj ali zadaj?',
  'Stay turned to the quiet spot and hold the left mouse button, then the right one. Louder with the left: the fox is ahead. Louder with the right: it is behind.':
    'Ostani v tihi točki in pridrži levi gumb miške, nato še desnega. Glasneje z levim: lisica je spredaj. Glasneje z desnim: lisica je zadaj.',
  'The antenna points where you look. Turn slowly past the loudest spot and back, and face the middle of it: the fox is that way. The antenna hears almost nothing from behind.':
    'Antena je usmerjena tja, kamor gledaš. Počasi se obrni čez najglasnejšo točko in nazaj ter se ustavi na sredini: tam je lisica. Od zadaj antena ne sprejema skoraj ničesar.',
  'Is it true?': 'Je smer točna?',
  'Hills hide a fox, and things reflect it. The edge of a wood, a house or a fence close by makes the loudest direction jump within a few steps: take several bearings as you run, and go by the middle. A steep slope far off is harder to tell: its direction stays, and only shifts slowly. In a valley do not trust it: climb to high ground and look again.':
    'Hribi signal zaslonijo, marsikaj pa ga odbije. Ob gozdnem robu, hiši ali ograji najglasnejša smer v nekaj korakih preskoči: med tekom določi več smeri in upoštevaj srednjo. Odboj od oddaljenega strmega pobočja je težje prepoznati, saj se smer premika le počasi. V dolini ji ne zaupaj: povzpni se višje in preveri znova.',
  'Draw a bearing, then another': 'Vriši smer, nato še eno',
  'Face the fox while it sends and press <kbd>Space</kbd>: a line on the map (<kbd>Tab</kbd>) shows the way you look, your bearing. Do it again from another place: the fox is where the lines cross. In Realistic, click where you think you are, and press <kbd>1</kbd> to <kbd class="lastKey">5</kbd> to number the line for its fox.':
    'Obrni se proti lisici, ko oddaja, in pritisni <kbd>preslednico</kbd>: črta na karti (<kbd>Tab</kbd>) pokaže smer tvojega pogleda. Ponovi z drugega mesta: lisica je tam, kjer se črti sekata. V realističnem načinu klikni, kjer misliš, da si, in s tipkami <kbd>1</kbd> do <kbd class="lastKey">5</kbd> črti daj številko lisice.',
  'Find the foxes, then the finish': 'Poišči lisice, nato cilj',
  '<span class="notSprint notFoxoring">Run up to a fox’s orange and white flag and it is found.</span><span class="onlySprint">Run up to a fox and it is found: beside it is a stand with red and white stripes.</span><span class="onlyFoxoring">Run right up to a fox and it is found. Look closely: it is a small box on the ground with a short antenna, and beside it a stake with a red registering device.</span> Any order will do. Then press <kbd>B</kbd> to hear the finish beacon, a transmitter near the finish, marked B on the map. Run up to its flag, and follow the tapes from it to the finish line. The beacon has to be the last: after another fox, register there again. More foxes beat a faster time, but a run over the time limit, or without a fox, does not count.':
    '<span class="notSprint notFoxoring">Steci do oranžno-bele zastavice in lisica je najdena.</span><span class="onlySprint">Ko pritečeš do lisice, je najdena: ob njej je rdeče-belo črtasto stojalo.</span><span class="onlyFoxoring">Ko pritečeš čisto do lisice, je najdena. Dobro poglej: to je majhna škatla na tleh s kratko anteno, ob njej pa količek z rdečo napravo za registracijo.</span> Vrstni red je poljuben. Nato pritisni <kbd>B</kbd>, da slišiš ciljni svetilnik, oddajnik blizu cilja, na karti označen z B. Steci do njegove zastavice in od tam sledi trakovom do ciljne črte. Svetilnik mora biti zadnji: če zatem najdeš še kakšno lisico, se pri njem registriraj znova. Več lisic šteje več kot boljši čas, tek čez časovno omejitev ali brez lisice pa ne šteje.',
  'Wear headphones. The attenuator makes the receiver less sensitive: with the mouse wheel, put more in as you get close, or every direction is as loud, and take it out when the tone is faint. The hiss falls as the signal rises. If loudness is hard to judge, the settings can add a second tone, whose pitch rises with the signal.':
    'Uporabi slušalke. Slabilnik zmanjša občutljivost sprejemnika: s kolescem miške slabljenje povečuj, ko se bližaš, sicer so vse smeri enako glasne, in ga zmanjšaj, ko je ton šibek. Čim močnejši je signal, tem tišji je šum. Če glasnost težko oceniš, v nastavitvah vklopi dodatni ton, ki je tem višji, čim močnejši je signal.',
  'Wear headphones. Gain is how sensitive the receiver is: with the mouse wheel, turn it up when the tone is faint, and down as you get close, or the quiet spot disappears.':
    'Uporabi slušalke. Ojačenje pove, kako občutljiv je sprejemnik: s kolescem miške ga povečaj, ko je ton šibek, in zmanjšuj, ko se bližaš, sicer tiha točka izgine.',

  // ── the keys ──
  'Keys': 'Tipke',
  'Running': 'Tek',
  'run forward, the way you look, and back': 'tek naprej, kamor gledaš, in nazaj',
  'sidestep, without turning': 'vstran, brez obračanja',
  'hold to sprint; a steady run restores stamina': 'pridrži za šprint; energijo vrača enakomeren tek',
  'look and turn': 'pogled in obračanje',
  'turn slowly, to find the exact direction': 'počasno obračanje, za natančno smer',
  'Receiver': 'Sprejemnik',
  'hold: louder if the fox is ahead': 'pridrži: glasneje, če je lisica spredaj',
  'hold: louder if it is behind': 'pridrži: glasneje, če je zadaj',
  'gain, how sensitive the receiver is: up or E for a louder tone': 'ojačenje, občutljivost sprejemnika: navzgor ali E za glasnejši ton',
  'attenuator: up or E for a louder tone': 'slabilnik: navzgor ali E za glasnejši ton',
  'foxes / finish beacon': 'lisice / ciljni svetilnik',
  'swap the receiver’s look': 'zamenjaj videz sprejemnika',
  'Map': 'Karta',
  'big map<span class="notFoxoring">; also before the start</span>': 'velika karta<span class="notFoxoring">; tudi pred startom</span>',
  'Map of the course': 'Karta proge',
  'You get the map after the start.': 'Karto dobiš po startu.',
  'draw a bearing: a line the way you look; also the middle mouse button': 'vriši smer: črto, kamor gledaš; tudi srednji gumb miške',
  'undo the last bearing': 'razveljavi zadnjo smer',
  'rub out any bearing: click it on the map': 'izbriši katerokoli smer: klikni jo na karti',
  '<kbd>1</kbd> to <kbd class="lastKey">5</kbd>': '<kbd>1</kbd> do <kbd class="lastKey">5</kbd>',
  'Realistic: number your last bearing, or the one you are placing; again to take it off': 'Realistično: številka za zadnjo smer ali za tisto, ki jo vrisuješ; ponovni pritisk jo odstrani',
  'Realistic, while placing: for the beacon': 'Realistično, med vrisovanjem: smer do svetilnika',
  'Realistic, while placing: rub out the line under the cursor': 'Realistično, med vrisovanjem: izbriši črto pod kazalcem',
  'Game': 'Igra',
  'close the map; pause, or resume': 'zapri karto; premor ali nadaljevanje',
  'show / hide the key list': 'pokaži / skrij seznam tipk',
  'Assisted / Realistic': 's pomočjo / realistično',
  'volume': 'glasnost',
  'yes, when the game asks; Esc is no': 'potrditev, ko igra kaj vpraša; Esc prekliče',
  'new course (in a run, it asks first)': 'nova proga (med tekom te prej vpraša)',

  // ── the map symbols ──
  'Map symbols': 'Znaki na karti',
  'Ground': 'Teren',
  'forest, good running': 'gozd, dobro prehoden',
  'open land': 'odprt teren',
  'thicket, slow': 'goščava, počasen tek',
  'ferns in the forest, a little slower': 'praprot v gozdu, malo počasneje',
  'marsh, slow; the filled patch is a pool': 'močvirje, počasen tek; zapolnjena ploskev je mlaka',
  'stream': 'potok',
  'contours, every <span id="contourStep"></span> m; every fifth is thicker': 'plastnice na <span id="contourStep"></span> m; vsaka peta je debelejša',
  'hilltop: its tick points downhill': 'vrh: črtica kaže navzdol',
  'hollow: its ticks point downhill, inward': 'kotanja: črtice kažejo navzdol, navznoter',
  'boulder, large boulder': 'balvan, velik balvan',
  'Made by people': 'Zgrajeni objekti',
  'road': 'cesta',
  'path': 'pot',
  'small path': 'steza',
  'stream through a pipe under a road': 'potok v cevi pod cesto',
  'ford: a small path through the water': 'brod: steza čez vodo',
  'fence': 'ograja',
  'building': 'stavba',
  'hayrack or open barn': 'kozolec ali odprt skedenj',
  'ruin': 'ruševina',
  'lookout tower': 'razgledni stolp',
  'hunting stand': 'lovska preža',
  'log stack': 'skladovnica hlodov',
  'The course': 'Proga',
  'start': 'start',
  'marked route: the corridor between the tapes, at the start and from the beacon to the finish': 'označena pot: koridor med trakovi, na startu in od svetilnika do cilja',
  'finish': 'cilj',
  'after the finish: a fox you did not find': 'po prihodu na cilj: lisica, ki ni najdena',
  'after the finish: the way you ran': 'po prihodu na cilj: tvoja pot',
  'after the finish, and in test mode: the quickest way': 'po prihodu na cilj in v testnem načinu: najhitrejša pot',
  'During a run': 'Med tekom',
  'a bearing, that is a direction you have drawn, with the fox’s number, or B for the beacon; in Realistic the number is what you gave it': 'vrisana smer s številko lisice ali B (svetilnik); v realističnem načinu številko daš ti',
  'a fox is somewhere in this circle, with its number': 'nekje v tem krogu je lisica s to številko',
  'a bearing for a fox you have found; after the finish, every bearing': 'smer do že najdene lisice; po prihodu na cilj vsaka smer',
  'Realistic: a bearing without a number': 'Realistično: smer brez številke',
  'Assisted: you, and where you look': 'S pomočjo: ti in smer tvojega pogleda',
  'a fox you have found': 'najdena lisica',
  'North is up. The small map shows the same land with every other contour; some small things are only on the big map (<kbd>Tab</kbd>).':
    'Sever (N) je zgoraj. Mala karta kaže isti teren z vsako drugo plastnico; nekateri manjši objekti so le na veliki karti (<kbd>Tab</kbd>).',

  // ── the settings ──
  'Settings': 'Nastavitve',
  'Graphics': 'Grafika',
  'Auto': 'Samodejno',
  'High': 'Visoka',
  'Medium': 'Srednja',
  'Low': 'Nizka',
  'Now at {level}. Goes down if the game runs slowly, up if it can.': 'Trenutno: {level}. Zniža se, če igra teče počasi, in zviša, ko je to mogoče.',
  'Stays at this level, however slowly the game runs.': 'Ostane na tej stopnji, tudi če igra teče počasi.',
  'Resolution': 'Ločljivost',
  'Full': 'Polna',
  'Reduced': 'Zmanjšana',
  'All the pixels your screen has.': 'Polna ločljivost zaslona.',
  'All the pixels your screen has. If the game is slow even at Low, Auto reduces them.': 'Polna ločljivost zaslona. Če igra teče počasi tudi pri nizki grafiki, se samodejno zmanjša.',
  'Fewer pixels: faster, but less sharp.': 'Manj slikovnih pik: igra teče hitreje, slika pa je manj ostra.',
  'Lowered by Auto: the game was slow even at Low. Choose Full to keep it sharp.': 'Samodejno zmanjšana, ker je igra tekla počasi tudi pri nizki grafiki. Za ostro sliko izberi »Polna«.',
  'Another language starts the lesson again.': 'Ob menjavi jezika se lekcija začne znova.',
  'Another language closes this result.': 'Ob menjavi jezika se ta rezultat zapre.',
  'Volume': 'Glasnost',
  '{n}%': '{n} %',
  'The − and + keys change it too.': 'Spreminjata jo tudi tipki − in +.',
  'This page is silent whatever is set here (?mute in its address).': 'Ta stran je utišana ne glede na to nastavitev (?mute v naslovu).',
  'Mouse sensitivity': 'Občutljivost miške',
  'Ferrite rod': 'Feritna antena',
  'Loop': 'Okvirna antena',
  'They look different but work the same.': 'Videz je drugačen, delovanje enako.',
  'Off': 'Izklopljeno',
  'On': 'Vklopljeno',
  'A second tone beside the Morse: the stronger the signal, the higher it is.':
    'Ton, ki se sliši ob Morsejevih znakih: čim močnejši je signal, tem višji je.',
  'View bob': 'Zibanje kamere',
  'The view goes up and down a little with your steps.': 'Kamera se s koraki rahlo dviga in spušča.',
  'Key list': 'Seznam tipk',
  'On the screen during a race. H shows or hides it at any time.': 'Med tekom je na zaslonu. Tipka H ga kadarkoli pokaže ali skrije.',
  'Test mode': 'Testni način',
  'For developing the game: endless stamina, a very fast sprint, every fox and the quickest way on the map<span class="only2">, and the ways by which the fox on air reaches you</span>. A run with it does not count.':
    'Za razvoj igre: neomejena energija, zelo hiter šprint, na karti pa vse lisice in najhitrejša pot<span class="only2"> ter poti, po katerih te doseže signal lisice, ki oddaja</span>. Tek v tem načinu ne šteje.',

  // ── when the game cannot run ──
  'Reload': 'Znova naloži',
  'The picture was lost': 'Prikaz igre se je prekinil',
  'The browser stopped the game’s 3D graphics. The graphics driver may have restarted, or too many pages were using 3D graphics.':
    'Brskalnik je ustavil 3D-grafiko igre. Morda se je znova zagnal grafični gonilnik ali pa je 3D-grafiko uporabljalo preveč strani.',
  'Your run is saved: reload, and it comes back paused.': 'Tvoj tek je shranjen: ko znova naložiš stran, bo na premoru.',
  'This run is over, but reloading gives you the same course.': 'Ta tek je končan, a ob novem nalaganju dobiš isto progo.',
  'Reload to get the picture back, on the same course.': 'Znova naloži stran: igra se bo odprla na isti progi.',
  'No 3D graphics': 'Ni 3D-grafike',
  'Fox Hunt draws its forest with WebGL 2, and this browser could not start it. Use a current Chrome, Edge, Firefox or Safari, turn on hardware acceleration in its settings, close other pages with 3D graphics, then reload.':
    'Igra nariše gozd z WebGL 2, ta brskalnik pa ga ni mogel zagnati. Uporabi novejši Chrome, Edge, Firefox ali Safari, v nastavitvah vklopi strojno pospeševanje, zapri druge strani s 3D-grafiko in znova naloži stran.',
  'The game did not start': 'Igra se ni zagnala',
  'Something went wrong while the forest was being built. Reload to try again.': 'Med ustvarjanjem gozda je šlo nekaj narobe. Znova naloži stran in poskusi še enkrat.',

  // ── a phone or a tablet ──
  'You find five radio transmitters hidden in a forest, by ear. The game is played on a computer, with a keyboard, a mouse and headphones. It has no touch controls.':
    'Po sluhu poiščeš pet radijskih oddajnikov, skritih v gozdu. Igra se na računalniku, s tipkovnico, miško in slušalkami. Upravljanje z dotikom ni podprto.',
  'Open this address on a computer:': 'Odpri ta naslov na računalniku:',
  'Copy the link': 'Kopiraj povezavo',
  'Link copied.': 'Povezava je kopirana.',
  'Send it to myself': 'Pošlji si povezavo',
  'That did not work. Hold a finger on the address to select it.': 'Ni uspelo. Pridrži prst na naslovu, da ga označiš.',
  'To read here and now: <a href="ardf/">What is ARDF?</a>': 'Preberi kar tukaj: <a href="ardf/">Kaj je ARG?</a>',
  'If you do have a keyboard here, the game may still work.': 'Če imaš tu tipkovnico, bo igra morda vseeno delovala.',
  'Open it anyway': 'Vseeno odpri',

  // ── the first lesson. What it quotes from the HUD is as it stands there: Oddaja, Signal ──
  'First lesson · step {step} of {all}': 'Prva lekcija · {step}. korak od {all}',
  'This is the start. Every run begins between two red and white tapes: run along them to the two posts at the end and some ten steps on. Hold W or ↑ to run the way you look, and turn with the mouse or the ← → keys.':
    'To je start. Vsak tek se začne med dvema rdeče-belima trakovoma: teci med njima do dveh drogov na koncu in še kakih deset korakov naprej. Drži tipko W ali ↑, da tečeš, kamor gledaš, obračaj pa se z miško ali tipkama ← →.',
  'Hold W to run. A and D step sideways, they do not turn you. If the mouse does not turn you, click in the picture.':
    'Za tek drži tipko W. S tipkama A in D stopaš vstran, ne obračata te. Če se z miško ne obračaš, klikni na sliko.',
  'You hear a fox: a hidden radio transmitter, sending Morse code. Turn all the way round, with the mouse or the ← → keys. The tone gets louder and quieter.':
    'Slišiš lisico: skriti radijski oddajnik, ki oddaja Morsejeve znake. Z miško ali tipkama ← → se obrni za cel krog. Ton je enkrat glasnejši, drugič tišji.',
  'If the mouse does not turn you, click in the picture. If you hear nothing, press + for more volume.': 'Če se z miško ne obračaš, klikni na sliko. Če ne slišiš ničesar, s tipko + povečaj glasnost.',
  'Turn slowly until the tone almost fades, and stop there. This quiet spot gives you the direction.': 'Počasi se obračaj, dokler ton skoraj ne izgine, in se tam ustavi. Ta tiha točka ti pove smer.',
  'The Signal bar at the bottom left shows the same: stop where it is shortest. The ← → keys turn more slowly than the mouse.': 'Enako kaže vrstica »Signal« spodaj levo: ustavi se, kjer je najkrajša. S tipkama ← → se obračaš počasneje kot z miško.',
  'Hold the left mouse button (or F), then the right (or G). Which is louder?': 'Pridrži levi gumb miške (ali F), nato desnega (ali G). Kdaj je glasneje?',
  'This is the quiet spot: the fox is straight ahead or straight behind. The two mouse buttons tell which.': 'To je tiha točka: lisica je naravnost spredaj ali naravnost zadaj. Kje, povesta gumba miške.',
  'This is the other quiet spot, so the fox should now be ahead. Check it.': 'To je druga tiha točka, torej bi morala biti lisica zdaj spredaj. Preveri.',
  'Louder with the right button: the fox is behind you. Turn round, half a circle, until the tone almost fades again.': 'Glasneje je z desnim gumbom: lisica je za tabo. Obrni se za pol kroga, dokler ton spet skoraj ne izgine.',
  'You have turned away from the quiet spot. Turn slowly until the tone almost fades again.': 'Nisi več v tihi točki. Počasi se obračaj, dokler ton spet skoraj ne izgine.',
  'There are two quiet spots, half a circle apart. Turn until the tone has been loud and fades again, and stop there.': 'Tihi točki sta dve, pol kroga narazen. Obračaj se, da ton postane glasen in spet potihne, ter se tam ustavi.',
  'Hold one button at a time, for a second or two, without turning. The Signal bar shows which is louder.': 'Drži po en gumb naenkrat, sekundo ali dve, in se ne obračaj. Vrstica »Signal« pokaže, kdaj je glasneje.',
  'Louder with the left button: the fox is ahead. Press Space to draw a line on the map from you towards it. This line is called a bearing.': 'Glasneje je z levim gumbom: lisica je spredaj. Pritisni preslednico in na karto se vriše črta od tebe proti njej. Tako vrišeš smer.',
  'Turn to the quiet spot with the fox ahead, then press Space. The middle mouse button does the same.': 'Obrni se v tiho točko, tako da je lisica pred tabo, in pritisni preslednico. Enako naredi srednji gumb miške.',
  'That line points the wrong way: what you hear is behind you. Press Z to take the line away, turn round to the other quiet spot and press Space again.': 'Ta črta kaže v napačno stran: kar slišiš, je za tabo. S tipko Z jo razveljavi, obrni se v drugo tiho točko in znova pritisni preslednico.',
  'That line misses. Press Z to take it away, turn until the tone almost fades, and press Space again.': 'Ta črta ne kaže proti lisici. S tipko Z jo razveljavi, obračaj se, dokler ton skoraj ne izgine, in znova pritisni preslednico.',
  'The fox is somewhere along that line. A second line from another place shows where. Run {aside} for about 25 seconds.': 'Lisica je nekje na tej črti. Kje, pokaže druga črta z drugega mesta. Teci {aside} okoli 25 sekund.',
  'sideways, with A or D,': 'vstran, s tipko A ali D,',
  'sideways to the left, with A,': 'v levo, s tipko A,',
  'sideways to the right, with D,': 'v desno, s tipko D,',
  'That is far enough. Find the quiet spot again, check with the two mouse buttons that the fox is ahead, and press Space.': 'Dovolj daleč. Spet poišči tiho točko, z gumboma miške preveri, da je lisica spredaj, in pritisni preslednico.',
  'These two lines start too close together. Run further sideways (A or D), then find the quiet spot again and press Space.': 'Ti črti se začneta preblizu skupaj. Teci še naprej vstran (A ali D), nato spet poišči tiho točko in pritisni preslednico.',
  'Turn until the tone almost fades. If it is louder with the right button, turn round to the other quiet spot. Then press Space.': 'Obračaj se, dokler ton skoraj ne izgine. Če je glasneje z desnim gumbom, se obrni v drugo tiho točko. Nato pritisni preslednico.',
  'Run away from the line, not along it.': 'Teci stran od črte, ne vzdolž nje.',
  'On the map, the arrow is you.': 'Puščica na karti si ti.',
  'Press Tab for the big map: the arrow is you.': 'Pritisni Tab za veliko karto: puščica si ti.',
  'The fox is where the two lines cross. Run there, right up to its orange and white flag. Stop now and then to find the quiet spot again.': 'Lisica je tam, kjer se črti sekata. Steci tja, prav do oranžno-bele zastavice. Vmes se kdaj ustavi in spet poišči tiho točko.',
  'Run to where the lines cross, then look for the flag.': 'Teci tja, kjer se črti sekata, in poišči zastavico.',
  'Your map no longer has two lines that cross at the fox. Draw them again: one here, and one from further to the side.': 'Na karti ni več dveh črt, ki bi se sekali pri lisici. Vriši ju znova: eno od tod in eno z mesta bolj ob strani.',
  'The fox is getting further away. Stop, find the quiet spot and check with the two mouse buttons: the fox may be behind you.': 'Lisica se oddaljuje. Ustavi se, poišči tiho točko in preveri z gumboma miške: lisica je morda za tabo.',
  'The receiver is turned up too high for a clear quiet spot. Turn it down (Gain, at the bottom left) with the mouse wheel or Q until the tone fades again there.': 'Sprejemnik je preobčutljiv, da bi se tiha točka jasno slišala. Zmanjšaj ojačenje (»Ojač.« spodaj levo) s kolescem miške ali tipko Q, da ton tam spet potihne.',
  'You are getting close, and the tone is too loud for a clear quiet spot. Turn the receiver down with the mouse wheel or Q.': 'Lisica je blizu in ton je preglasen, da bi se tiha točka jasno slišala. Zmanjšaj ojačenje s kolescem miške ali tipko Q.',
  'The tone is too faint. Turn the receiver up (Gain, at the bottom left) with the mouse wheel or E.': 'Ton je prešibek. Povečaj ojačenje (»Ojač.« spodaj levo) s kolescem miške ali tipko E.',
  'You found the fox. There {n:is|are} {count} on this course, and now they take turns, {s} seconds each. Listen: a long tone ends this turn, and another opens the next.':
    'Lisica je najdena. Na tej progi {n:je|sta|so|jih je} {count}, zdaj pa oddajajo izmenično, vsaka po {s} {s:sekundo|sekundi|sekunde|sekund}. Poslušaj: dolg ton konča to oddajo, naslednji začne novo.',
  'two': 'dve',
  'three': 'tri',
  'four': 'štiri',
  'five': 'pet',
  'Next, a bearing on fox {next}. It is further away and will be faint: turn the receiver up with the mouse wheel or E before its turn.': 'Zdaj določi smer do lisice {next}. Dlje je in bo šibka: še pred njeno oddajo povečaj ojačenje s kolescem miške ali tipko E.',
  'Now take a bearing on fox {next}. Wait for its turn: “On air” at the bottom left shows which fox sends. Then find its quiet spot, check with the two mouse buttons and press Space.': 'Zdaj določi smer do lisice {next}. Počakaj nanjo: »Oddaja« spodaj levo pove, katera je na vrsti. Nato poišči tiho točko, preveri z gumboma miške in pritisni preslednico.',
  'This is fox {next}.': 'To je lisica {next}.',
  'Find its quiet spot, check with the two mouse buttons and press Space.': 'Poišči njeno tiho točko, preveri z gumboma miške in pritisni preslednico.',
  'That turn is over. Now fox {next} is sending: take the bearing on this one instead.': 'Oddaja je mimo. Zdaj oddaja lisica {next}: raje določi smer do nje.',
  'That turn is over, and the fox you have found is sending again. Wait for fox {next}, and be ready to find its quiet spot.': 'Oddaja je mimo in spet oddaja že najdena lisica. Počakaj na lisico {next} in se pripravi, da poiščeš njeno tiho točko.',
  'There is no hurry: a turn is long. If you do not finish in this one, another fox comes after it.': 'Ne mudi se: oddaja je dolga. Če ti zdaj ne uspe, pride za njo na vrsto druga lisica.',
  'A long tone opens each turn. Begin to turn as soon as you hear it.': 'Vsako oddajo začne dolg ton. Začni se obračati takoj, ko ga slišiš.',
  'You can hear it too: the number of short beeps at the end of a call is the fox’s number. Listen for {next}.': 'To se tudi sliši: številka lisice je število kratkih piskov na koncu klica. Prisluhni, kdaj bo {next}.',
  'Its turn ends in {s}\u00a0s.': 'Oddaja se konča čez {s}\u00a0s.',
  'Fox {on} is sending. Fox {next} in {s}\u00a0s.': 'Oddaja lisica {on}. Lisica {next} čez {s}\u00a0s.',
  'That was fox {by}: the line has its colour. Press Z to take it away. Now fox {next} is sending: find its quiet spot and press Space.': 'To je bila lisica {by}: črta je v njeni barvi. S tipko Z jo razveljavi. Zdaj oddaja lisica {next}: poišči njeno tiho točko in pritisni preslednico.',
  'That was fox {by}: the line has its colour. Press Z to take it away and wait for fox {next}.': 'To je bila lisica {by}: črta je v njeni barvi. S tipko Z jo razveljavi in počakaj na lisico {next}.',
  'That is a bearing on fox {next}. In a run you would take a second one from elsewhere and go there. Here, only the finish is left: press B to hear the finish beacon.': 'To je smer do lisice {next}. V pravem teku zdaj vrišeš še eno z drugega mesta in stečeš tja. Tu ostane le še cilj: pritisni B, da slišiš ciljni svetilnik.',
  'The beacon is a transmitter near the finish that sends all the time. B switches the receiver between the foxes and it.': 'Svetilnik je oddajnik blizu cilja, ki oddaja ves čas. B preklaplja sprejemnik med lisicami in njim.',
  'The finish beacon is found in the same way. Turn to the quiet spot, check with the two mouse buttons that the beacon is ahead, and press Space.': 'Ciljni svetilnik poiščeš enako. Obrni se v tiho točko, z gumboma miške preveri, da je svetilnik spredaj, in pritisni preslednico.',
  'Louder with the left button: the beacon is ahead. Louder with the right: turn round to the other quiet spot.': 'Glasneje z levim gumbom: svetilnik je spredaj. Glasneje z desnim: obrni se v drugo tiho točko.',
  'Run along that line to the beacon, right up to its orange and white flag: that registers it. On the map it is the circle marked B.': 'Po tej črti teci do svetilnika, čisto do njegove oranžno-bele zastavice: tako se registriraš. Na karti je svetilnik krog z oznako B.',
  'The beacon is getting further away. Stop, find the quiet spot and check with the two mouse buttons: the beacon may be behind you.': 'Svetilnik se oddaljuje. Ustavi se, poišči tiho točko in preveri z gumboma miške: svetilnik je morda za tabo.',
  'Run to the circle marked B.': 'Teci do kroga z oznako B.',
  'The beacon is registered: it always comes last, after the foxes. Now run between the red and white tapes to the finish line.': 'Registracija je opravljena: svetilnik vedno pride na vrsto zadnji, za lisicami. Zdaj teci med rdeče-belima trakovoma do ciljne črte.',
  'The finish is the double circle.': 'Cilj je dvojni krog.',
  'This is the finish beacon, which comes later. Press B to go back to the fox.': 'To je ciljni svetilnik, ki pride na vrsto pozneje. Pritisni B, da se vrneš k lisici.',
  'This is the finish beacon, which comes later. Press B to go back to the foxes.': 'To je ciljni svetilnik, ki pride na vrsto pozneje. Pritisni B, da se vrneš k lisicam.',
  'These are the foxes again. Press B to go back to the finish beacon.': 'To so spet lisice. Pritisni B, da se vrneš k ciljnemu svetilniku.',
};

export default {
  name: 'Slovenščina',
  words,
  forms: 4,
  plural: n => { const last = n % 100; return last === 1 ? 0 : last === 2 ? 1 : last === 3 || last === 4 ? 2 : 3; },
  decimal: ',',
  // What the texts call Z and − is printed elsewhere on a Slovenian keyboard than on an English one, whose places the game goes by.
  keys: { z: 'KeyZ', '-': 'Minus' },
};
