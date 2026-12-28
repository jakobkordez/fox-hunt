# What the 2 m band is modelled on

Nobody who made this band had run on 2 m. It was built from guesses, then checked against what is published. The numbers are
`CFG.vhf` in `src/config.js`, and the constants at the top of each part of `src/twoMetres.js` and `src/vhfPath.js`.

## Sources, and what was taken from each

- [ON4CHE, 2m ARDF behaviour](https://www.snw.uba.be/downloads/2mRef_V1.pdf): two kinds of reflection. Local ones, off edges of woods, houses, fences and the like, from a few metres to a hundred, turn fast as you run. Geographical ones, off hills, shift slowly, are hard to recognise and may be stronger than the fox; in a valley only going up helps. Behind a hill the signal first falls as you climb.
- [IARU Region 1 rules, part B, 2026](https://www.iaru-r1.org/about-us/committees-and-working-groups/ardf/documents/ardf-rules/), T2.8: 0.25 to 1 W, horizontal, 2 to 3 m up, 8 to 15 words a minute; A2A, with the carrier either keyed or continuous. 27.3: "All transmitters including the beacon(s) shall be clearly audible during the whole competition from the start point, using a receiver of average sensitivity." See the next part.
- [G3ZOI, ROX2-K](https://www.qsl.net/g3zoi/docs/rox2k): a pitch tone (squeaker) that follows the carrier; UK and many European events send a continuous carrier, some championships a keyed one. The game's is continuous.
- [G3ZOI, ROX2-T](https://www.qsl.net/g3zoi/docs/rox2t) and [About ARDF](https://www.qsl.net/g3zoi/docs/about-ardf): plain AM sets without AGC, judged by loudness.
- [RigExpert FoxRex 144 manual](https://www.rigexpert.com/files/product_documentation/fr144/UserManual_RX144MHZen_1.pdf): attenuator of 120 dB in steps of 5; beam ±32° at -3 dB; the pitch tone is an extra beside the audio, switched on and off. Its attenuator also closes by itself at full scale; the game's does not.
- [VK3YNG sniffer manual](http://www.foxhunt.com.au/2m_sniffer/manual.htm) and [G4KWQ's receiver](https://www.qsl.net/g4kwq/g4kwq_005.htm): pitch tone in one ear, audio in the other; the highest pitch of the sniffer is 2 kHz (or 8).
- [PA0NHC's 2 m antenna](https://pa0nhc.nl/ARDFant2m/ant2m.html): front to back over 20 dB across more than 180°. Runners take the maximum, and close in also a minimum with the beam pointed at the sky, which the game does not have.
- [WB6BYU, equipment design](https://ardf-r2.org/wb6byu/ardf_equipment_design_considerations.shtml): no other lobe within 15 dB; AM detector.
- [W0QE, transmitter hunting basics](https://www.w0qe.com/transmitter_hunting_basics.html): some 10 dB for each halving of the distance within about 1000 feet; reflected bearings change quickly, the direct one is steady.
- [ITU-R P.833-9](https://www.itu.int/rec/R-REC-P.833), table 1 and equations 1 and 2: loss in woodland, 0.04 dB/m and at most 9.4 dB at 106 MHz, horizontal. Worked out for 144 MHz: 0.05 dB/m and 11 dB.
- [NZ0I, on-foot VHF equipment](https://www.qsl.net/nz0i/equipment/vhffoot.htm): close to the transmitter the straight signal overwhelms reflections.
- [Sniffer guide, ARDF Australia](https://ardf.org.au/sniffer-guide/): metal fences and hills reflect.

## Heard at the start

The rule is kept by two things.

- **The receiver is as sensitive as a real one.** Until December 2026 it was far less so: with the attenuator all the way out, 328 of 500 foxes were not clearly heard at the start. The sum, for the straight way with
  nothing in it: 1 W (ERP, the most T2.8 allows) from 2.5 m up to a beam 1.5 m up and 1500 m off. The flat-earth formula (40 log d less 20 log of the two heights) takes 116 dB, which leaves -77 dBm at a receiver behind a
  beam of 6 dBi. A plain AM receiver gives 10 dB of signal over noise at some 0.5 µV (-113 dBm), a good one at 0.2 µV (-121): so there are 36 to 44 dB to spare for hills and forest, and 6 less with 0.25 W. The game had 19 and has 39
  (`gain`: the attenuator ends 20 dB further out, and still has its 120 dB). The formula is textbook; the receivers' sensitivity and the beam's gain are what such sets usually have, not from one of the sources above.
- **Places are chosen by it.** A Classic transmitter is only put where its straight way alone is `clear` and `spare` dB more at the start; a finish only where a beacon near it would be. The course does not depend on the band, so this
  holds for the courses on 80 m too. It turns down few places: hills take as much as before, and a bearing lies as often.

"Clearly audible" is taken as a tone 10 dB over the hiss, as the sensitivity of a receiver is given. At the start of 400 courses the faintest of 2000 foxes is 12.7 dB over it, the faintest beacon 16.1.
A run begins with 10 dB of the attenuator in (`startGain`, a guess): four foxes in five are clearly heard then, and few are loud all round.

## Still guesses

In the order of how much they matter to play:

1. How strong reflections are and how often a bearing lies (`reflect`, `mirrors`, `steepFrom`, `steepFull`, `faceSize`, `mirrorTurn`, `nearEdge`, `nearHouse`, `nearFence`), and so the aims of `npm run bearings`.
2. How much more than a knife edge a hill takes (`hillShadow` 1.2).
3. Over how many metres a near reflection comes and goes (4.5), and how far a wood's edge reaches (45). That wet ground makes it worse is ON4CHE's; how much (`nearWet`) is not.
4. The loss with distance past 300 m (it falls slower than the flat-earth formula has it), and the strength of a transmitter (`power`) against the receiver's full volume.
5. The ripple (`ripple`).
6. The hiss (`hiss`, `hissHalf`, `hissBand`), the tone's harmonics, and the pitch tone's lowest note, loudness and range in dB.
