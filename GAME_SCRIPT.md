# SLINGER — Complete Game Script & Design Bible

> **For any AI or collaborator reading this:** this file is the single source of truth for what *Slinger* is.
> It covers the premise, canon, characters, every chapter's script (all spoken lines, in order), the memory
> flashbacks, gameplay systems, enemies, art/audio direction and the code layout. When you suggest changes,
> keep to the **Canon rules** in section 2 unless the creator says otherwise. Lines in quotes are the exact
> in-game dialogue.

---

## 0. One-paragraph summary

*Slinger* is a single-player, story-driven, first-person action game that runs in a web browser (Three.js).
You play **Kael Arden**, 33, who wakes from a cryo-pod with no memory after **twelve years** asleep. A
"miracle cure" called the **Lazarus Serum** mutated inside everyone who took it and turned them into the
**Turned**, and their endless suffering pools into a toxic force called **karma** that is rotting the world.
Kael's genes were rewritten by **Project SLINGER**: he throws **fire from his bare hands**, and later
**storm** and **frost** borrowed from rescued teammates. Over a prologue and four chapters he wakes his old
squad, fights to the serum's source, **Patient Zero**, and releases a cure as rain. Along the way four
**memory flashbacks** give back the ordinary life he lost: his mom and dad, school and football with friends,
and his little sister **Mira**, who is still asleep in **pod 14**. The game ends with Kael opening her pod.

**Genre:** narrative FPS / "spell-slinger" shooter. **Length:** ~60–90 minutes.
**Platform:** desktop browser, mouse and keyboard. **Tone:** grim and ember-lit, but the heart of the story is
family, memory, and a promise kept.

---

## 1. Logline and pitch

**Logline:** A man with fire in his hands wakes up twelve years after the end of the world, remembering
nothing, and has to piece together who he was in time to save the sister he promised never to leave.

**Pitch pillars**
1. **Your hands are the weapon.** No guns. Two fully animated hands throw fire, chain lightning and ice.
2. **Remembering is the reward.** Every chapter gives back a piece of Kael's past as a playable-feeling
   cinematic memory, warm and golden against the burnt present.
3. **Wake the squad.** Each chapter ends a rescue: a cryo-pod opens, a teammate joins, a new element unlocks.
4. **Heal the world.** The finale doesn't just kill the villain; it puts the fires out.

---

## 2. Canon rules (do not contradict)

| Fact | Canon |
|---|---|
| Protagonist | **Kael Arden**, Subject One (Pod N01) of Project SLINGER. Blank graft, set by his first bond at the tree-of-life altar. |
| Age | Born ~33 years before the game. Went into the pod at **21**, the night of the outbreak. Slept **12 years**. Body is still 21. |
| Family | **Daniel Arden** (dad, Halcyon geneticist, co-built SLINGER with Oren Hale), **Elena Arden** (mom), **Mira Arden** (little sister, 10 years younger than Kael). |
| Mira | Was 10 on the night of the outbreak. Sealed in **pod 14**, next to Kael. Her graft never stabilised, so her pod is in **medical hold** (amber light). Her file was sealed by Dr. Hale. She is still a child in the pod. |
| Parents | Were **too old for the graft** ("The graft only takes in the young"). They stayed behind to seal the kids in. Their fate is **unknown** at the end of the game (open thread for a sequel). |
| Amnesia | Long cryo-sleep scrambles memory; it "comes back in pieces" when something stirs it (a voice, a place, fire). |
| The Lazarus Serum | Made by **Halcyon Biotech** in **Lab 7**. Sold as a cure for every disease; ~2 billion people took it. Twelve years ago it mutated in every host on one night. |
| The Turned | Former serum takers. Not dead. In constant pain. |
| Karma (karmic energy) | The suffering of the Turned doesn't fade; it pools like floodwater. Where it gathers, crops rot, rivers sour and fires light themselves. Surface karmic index at game start: **97%**. |
| Project SLINGER | Volunteers whose genes were rewritten to command elements, then put in cryo while the grafts settled. Almost every graft was rejected. Oren's fix: the last grafts were left **blank**, set to whatever element the subject bonds with first (the tree-of-life altar in Lab 7). Each squad member chooses their own theme there. |
| Gauntlets | The SLINGER gauntlets regulate a bonded graft. Without them the element sprays wild and burns the wearer. |
| Grafts and roles | SLINGER grafts were left blank and bond with the first element they touch (Oren's design). Each player bonds one at the Lab 7 altar: Ember/Vanguard, Storm/Conductor, Frost/Warden, Tide/Mender (max 2 per role). Rescuing Sable (Ch. II) and Oren (Ch. III) upgrades everyone's gauntlets. |
| Home town | **Greyhollow**, a hill town above Lab 7. It has been burning for twelve years. |
| Villain | **Lord Aldous Osric**, chairman of Halcyon, took the very first dose a year early. He became **Patient Zero**, and the world's karma pours into him. |
| The cure | Needs the **original, unmutated strain** from Patient Zero's blood. Oren synthesises a reversal compound; the whole squad channels it together through their gauntlets, every element at once, into the clouds; it falls as rain. |

---

## 3. World and lore

- **Halcyon Biotech:** the corporation behind the serum. Chairman Aldous Osric. Its scientists Daniel Arden
  and Oren Hale ran Project SLINGER on the side. Oren flagged the Lazarus trials twice; Halcyon buried his
  reports and shipped the serum anyway.
- **Halcyon Research Lab 7:** a buried lab under Greyhollow. Contains the cryo bay (radial ring of capsule
  pods under tall "mushroom" light pillars), a circular hydraulic vault door, the serum lab with tall
  serum tanks, the **Trial of the Graft** (a test range built by SLINGER's founders to prove control of the chosen
  element before releasing the gauntlets), and a lift to the surface.
- **The outbreak night:** news reports of "violent reactions in every city that received the Lazarus Serum".
  Daniel ran home, grabbed his family and ran them through the burning town to the lab, where he and Oren
  sealed Kael and Mira into pods.
- **Twelve years later:** the sky is forge-red, Greyhollow still burns, the marshes rot, and above Castle
  Osric the clouds spiral into a karma vortex.

---

## 4. Characters

| Character | Role | Voice / personality | Subtitle colour |
|---|---|---|---|
| **Kael Arden** | Player character. Graft set at the altar. 21 in body, 33 in years. | Quiet, dry, stubborn. Guarded about having no memory; softens around Mira. Catchphrase energy: "I'm not running." | Ember orange `#ffb070` |
| **VESTA** | Caretaker AI of Lab 7. Floating drone with a soft blue light. Guides Kael through the whole game. | Calm, precise, gently dry humour. Apologises when protocol forces her hand. | Ice blue `#8fd8ff` |
| **Tink** | Small maintenance drone. Kept Kael's pod running alone for years. | Chirpy, anxious, proud, comic relief. Says good morning to the dead pods. | Gold `#ffc24a` |
| **Sgt. Sable Okafor** | Pod 02. Kael's squadmate before the sleep. | Tough, teasing, grieves later. Calls Kael "slinger". | Violet `#b8a8ff` |
| **Dr. Oren Hale** | Pod 03. Geneticist, designed the gauntlets, Daniel's lab partner for nine years. | Warm, guilt-ridden, scientific wonder even in horror. | Mint `#9ff0c8` |
| **Mira Arden** | Kael's little sister, pod 14. | Bright and clingy as a kid; "Promise you'll never leave me." | Pink `#ff9ec4` |
| **Mom (Elena Arden)** | Memory only. | Gentle, steady. "You look after her. Always." | Warm yellow `#ffd88a` |
| **Dad (Daniel Arden)** | Memory only. Halcyon scientist. | Loving, urgent on the outbreak night. | Soft blue `#a8c8ff` |
| **Tomás and Ben** | Kael's childhood friends (memory I). | Kids playing football. | Green `#b8e0a0` |
| **Patient Zero (Lord Aldous Osric)** | Final boss. Crowned, bloated with karma. | Grand, bitter, entitled. "I signed the cheque that built you." | Purple `#e070ff` |
| **Jun** | Pod 9, water graft, failed. Dead. | (Mentioned by Tink.) | — |

---

## 5. Story structure at a glance

| # | Chapter | Place | Goal | Unlocks / joins | Memory | Boss / set piece |
|---|---|---|---|---|---|---|
| P | **Prologue: Awakening** | Halcyon Research Lab 7, beneath Greyhollow | Wake up, survive the breach, pass the Trial of the Graft, claim the gauntlets | Theme chosen at the tree-of-life altar | A voice fragment ("Kael, wait for me!") | Serum-tank breach, Trial of Precision, Trial of Endurance |
| I | **Ashfall** | Greyhollow Village | Reach Pod 02 under the chapel | — | **Memory I: Home** (the swing) | Bell-tower horde survival |
| II | **The Ossuary** | Catacombs of Saint Corvin | Wake Sable, escape the catacombs | **Sable** joins, **Storm** unlocked | **Memory II: Mira's 7th birthday** (first brazier) | **Grave Brute, Warden of the Ossuary** |
| III | **Rotwood** | The Drowned Marches | Wake Oren, harvest 3 Blight Hearts, cross the bridge | **Oren** joins, **Frost** unlocked, med drone | **Memory III: The outbreak night** | Drowned Bridge ambush |
| IV | **Patient Zero** | Castle Osric | Break the pylons, defeat Patient Zero, release the cure | — | **Memory IV: The pods** | **Patient Zero** (3 phases, shield wards), cure rain |
| E | **Epilogue** | Lab 7, three days after the rain | Open pod 14 | **Mira** wakes | (Present day) | Reunion |

---

## 6. Full script

Format: **[Intro card]** is the text that types out on the chapter title screen. **Objective:** is the HUD
objective. `HINT` is an on-screen tutorial tip. `BANNER` is a big centred title. Dialogue is `SPEAKER: "line"`.

### PROLOGUE: AWAKENING
*Halcyon Research Lab 7, beneath Greyhollow*

**[Intro card]**
> Twelve years ago, on the night the Lazarus Serum turned the world, a handful of people were sealed into
> cryo-pods in a research lab beneath the town of Greyhollow.
> Nobody came back to wake them.
> This morning, Pod N01 opens.

#### Opening cinematic (first person, ~2.5 min, skippable by holding Space)

*Black. A heartbeat. Through frosted glass, the soft white glow of a light pillar overhead.*

VESTA (V.O.): "Pod N-zero-one. Vital signs stable. Releasing seal."

*Hydraulics hiss. The capsule canopy swings up and the frost clears.*

**The hands.** *Still lying down, Kael's arms rise slowly into view: bare forearms, lean and well defined,
veins and tendons visible, faint ember-orange light glowing under the skin of the wrists. The fingers flex
stiffly, like they haven't moved in years. He turns his hands over, palms up, and stares at them. A tremor
runs through them. Then they lower.*

*He sits up, swings his legs out of the capsule and stands, unsteady.*

**The headache.** *He looks left, then whips his head to the right too fast. A white flash: pain spikes
through his skull, the view lurches and blurs. His right hand comes up and clutches the side of his head;
the camera sags and tilts as he doubles over slightly. A ringing tone. The pain fades; the hand drops.*

KAEL: "Agh... my head..."
KAEL: "Where... where am I?"

*Across the bay, the great circular vault door unlocks: bolts retract with hydraulic thuds, the door rolls
aside on its track, steam venting. Two drones float through: VESTA (blue light) and Tink (small, gold).*

KAEL: "Hello? Is someone there?"
VESTA: "Easy. Don't try to walk yet. Your legs will remember in a minute."
KAEL: "Who... who are you?"
VESTA: "I am VESTA, caretaker intelligence of Halcyon Research Lab 7. And you are Kael Arden, Subject One of Project SLINGER."
TINK: "And I'm Tink! Maintenance drone. I kept your pod running all by myself. You're welcome!"
KAEL: "Kael... Arden?"
KAEL: "I don't remember any of it. Not my name. Not this place."
VESTA: "Long cryo-sleep scrambles memory. It comes back in pieces. You have been asleep for twelve years."
VESTA: "Walk with us. There is something you need to see."

*They walk past the ring of pods. Most are dark.*

VESTA: "Project SLINGER: volunteers whose genes were rewritten to command the elements, then put to sleep while the grafts settled."
VESTA: "Almost every graft was rejected. Dr. Hale left the last few blank, waiting for whatever element you bond with first. Yours held."
TINK: "That's Jun, pod nine. His graft never took. I still say good morning to him."
TINK: "Oh. And that's... pod fourteen."

*Inside a pod glowing amber: a sleeping girl, about ten years old.*

KAEL: "She's just a kid. Why is her light amber?"
VESTA: "Medical hold. Her graft never stabilised, so the pod will not release her. Her file was sealed by Dr. Hale."
KAEL: "M. Arden... Arden. That's my name."

*Memory flash: a white burst, a chime.*

A GIRL'S VOICE: "Kael! Kael, wait for me!"
KAEL: "Agh... That voice. I know that voice."
VESTA: "A memory fragment. They surface when something stirs them. Don't force it."
TINK: "I'll keep her pod warm, Kael. Promise."
VESTA: "Through the vault. There is more you need to see."

*Through the vault into the main lab: rows of tall glowing serum tanks.*

VESTA: "Halcyon built the Lazarus Serum in this lab. A cure for every disease. Two billion people took it."
VESTA: "These were its trial volunteers. Then, twelve years ago, it mutated inside everyone who had taken it. All in one night."
VESTA: "They didn't die. They Turned."
KAEL: "Twelve years ago... the night I went into that pod."
VESTA: "Yes. Someone got you here just in time."

*A skylight shaft: red light pours down.*

KAEL: "Is that the sky? Why is it red?"
VESTA: "That's Greyhollow, right above us. It has been burning ever since."
VESTA: "The Turned are in pain, always. That suffering doesn't fade. It pools. Your program called it karmic energy."
VESTA: "Where karma gathers, crops rot, rivers sour and fires light themselves. The whole world is decaying under it."
TINK: "Surface karmic index: ninety-seven percent. That's... the bad end of the number."

*Alarms. Red light. The serum tanks crack one after another and Turned spill out.*

VESTA: "Containment breach! The serum tanks!"

*Kael's hands rise again on their own, and flame bursts across his skin.*

KAEL: "My hands... they're burning!"
VESTA: "Your graft is waking up, and it's unstable. Fight, Kael!"

#### Prologue gameplay

1. **Objective: Put down the Turned.** Kael's graft is wild without gauntlets (spray, overload build-up, self-harm).
   `HINT` "Left Mouse — sling your element. Without the gauntlets it sprays wild, and holding it too long overloads you."
   `HINT` "WASD move · Mouse aim · Shift sprint · Space jump · Q dash"
   TINK: "Short bursts! Short bursts! You're hitting the ceiling!"
2. **Objective: Enter the Trial of the Graft.**
   VESTA: "Your graft is awake, and it will tear you apart without its gauntlets. They are sealed behind the Trial of the Graft."
   VESTA: "Protocol. I cannot override it. I am opening the way."
   TINK: "I tried overriding it. Twice. The door has opinions."
   VESTA: "The Trial of the Graft. SLINGER's founders were afraid of what you could become. They wanted proof of control first."
3. **Objective: Trial of Precision: light the sigils (0/6).** `BANNER` TRIAL OF PRECISION / Light all six sigils.
   `HINT` "Short bursts keep your aim tighter and your graft steady. Watch the crosshair — red means you're overloading."
   VESTA: "Turned in the range. The Trial doesn't pause for them — and neither should you."
   `BANNER` PRECISION — PASSED
4. **Objective: Trial of Endurance: survive (45s), then finish them.** `BANNER` TRIAL OF ENDURANCE
   VESTA: "Endurance. Your graft must hold under pressure. I've opened the holding pens. Forgive me."
   VESTA: "Creepers. Their blight sacs rupture — hit them before they reach you."
   `BANNER` ENDURANCE — PASSED
5. **Objective: Claim the gauntlets** (interact: "Take the gauntlets").
   VESTA: "Trial complete. The gauntlets are yours, Kael. They always were."
   `BANNER` THE EMBER GAUNTLETS / Your fire answers you now: true aim, no burns
   KAEL: "...It's quiet. The fire's quiet."
   TINK: "Oh, thank goodness. I was running out of fire extinguishers."
   VESTA: "Graft regulated. Now we can begin."
   `HINT` "Right Mouse — Fireball (30 Mana). Kills charge Wrath: when the ring is full press F."
6. **Objective: Take the lift to the surface.**
   VESTA: "Movement in the lift shaft. Show them what control looks like."
   VESTA: "Pods two and three are still drawing emergency power. Pod two is beneath the old chapel in Greyhollow."
   KAEL: "Then that's where we start."
   TINK: "Field trip!"

**[Outro]** The lift climbs for a long time. When the doors grind open, the heat hits you like a wall, and the
whole sky is the colour of a forge.

---

### CHAPTER I: ASHFALL
*Greyhollow Village. Dusk, burning, ash falling.*

**[Intro card]**
> The vault lift opens onto the hills above Greyhollow. Twelve years ago, six thousand people lived here.
> Kael does not remember a single one of them.
> Now the town burns, and nothing that walks its streets is human anymore.
> VESTA has traced a second SLINGER pod to the catacombs beneath the old chapel. It is still drawing power.
> Someone inside it is still alive.

1. **Objective: Head down into Greyhollow.**
   KAEL: "The whole valley is on fire... why does this road feel familiar?"
   VESTA: "Karmic saturation here is extreme. The fires feed on it. They will not go out on their own."
   `HINT` "Left Mouse — Ember Bolts. With the gauntlets your aim holds true and the fire never burns you."
2. **Objective: Clear the market square.**
   KAEL: "They're clawing up out of the cobbles — the whole square's crawling!"
   `HINT` "Right Mouse — Fireball. Big explosion, costs 30 Mana (blue bar)"
3. **Objective: Find the house with the swing.**
   KAEL: "Wait. That house by the dead tree... the one with the swing. I know that swing."
   VESTA: "Your heart rate just spiked, Kael. Go and look. The chapel can wait a minute."
   *(Interact: "Touch the swing" → **MEMORY I: HOME**, see section 7.)*
   KAEL: "Mira. My little sister. I pushed her on that swing a thousand times."
   KAEL: "VESTA... the girl in pod fourteen. M. Arden. That's Mira, isn't it?"
   VESTA: "Her file is sealed. But her genetic markers match yours, Kael. She is your sister."
   KAEL: "Then I'm getting her out of there. Whatever it takes."
   VESTA: "Then we need help. Pod 02 is under the chapel. Go."
4. **Objective: Reach the chapel.**
   VESTA: "The pod signal is strongest under the chapel. Head there."
   KAEL: "Someone scratched a message into the chapel door. "THE BELLS DRAW THEM. RING AND RUN.""
   VESTA: "Confirmed: Pod 02 is directly beneath us. But the graveyard behind the chapel is thick with Turned."
   VESTA: "The bell tower to the east. Ring it, and they will come to you instead of swarming the crypt."
   KAEL: "Ring and run. Except I'm not running."
   `HINT` "Kills charge your WRATH. When the ring is full press F to unleash it."
5. **Objective: Ring the chapel bell → Survive the horde (50s).** `BANNER` THE HORDE COMES / Survive
   VESTA: "Every Turned in the valley heard that. They are converging on you. Hold your ground."
   VESTA: "Creepers. Their blight sacs are full of concentrated karma — burst them from range."
6. **Objective: Descend into the catacombs.**
   VESTA: "The graveyard has thinned. The crypt behind the chapel leads down to the catacombs, and to Pod 02."
   KAEL: "They were buried here before the serum... and the karma is still pulling them up."

**[Outro]** You descend the worn crypt steps. Somewhere below, under ten thousand old bones, a cryo pod hums on
the last of its power.

---

### CHAPTER II: THE OSSUARY
*Catacombs of Saint Corvin. Bone walls, braziers, darkness.*

**[Intro card]**
> Beneath Saint Corvin's chapel lie ten thousand dead, stacked in walls of bone.
> The SLINGER program hid a second annex down here, behind the oldest ossuary wall, where nobody would ever think to dig.
> Pod 02: Sergeant Sable Okafor. Status: alive.

1. **Objective: Wake Pod 02 — Sable.**
   VESTA: "Pod 02 is directly ahead. Life signs weak but stable. Twelve years in the ice."
   KAEL: "Sable Okafor... VESTA, did I know her?"
   VESTA: "Your file says she beat you at everything. You will have to take my word for it."
   VESTA: "Thawing sequence complete. Releasing seal."
   SABLE: "Kael? Kael Arden... You look exactly the same. Where's Commander Reyes? Why does it smell like a funeral?"
   KAEL: "I'm sorry. I don't remember you. I barely remember anything."
   SABLE: "We went under the same night, slinger. You walked into that bay holding your little sister's hand, and you wouldn't let go until the doctors made you."
   KAEL: "Mira. Her pod never opened. And Reyes... everyone's gone, Sable. Twelve years. The serum turned them all."
   SABLE: "...Twelve years. Fine. I'll grieve later."
   SABLE: "Memory or not, you still can't aim without those gauntlets. Let's go break something."
   VESTA: "Syncing Sergeant Okafor's graft data to the squad. Every gauntlet runs hotter now."
   `BANNER` GAUNTLET UPGRADE / Sable's graft data tunes every gauntlet in the squad (a per-chapter upgrade for every player, whatever their theme)
   `HINT` "Sable now fights alongside you from the galleries: watch for her lightning strikes."
2. **Objective: Light the Ossuary braziers (0/3).**
   VESTA: "The annex exit is behind a thermal lock. Three heat sensors in three chambers. Ignite the braziers beside them."
   SABLE: "I'm taking the upper galleries. You walk in the front door like always."
   `HINT` "Skeletons shoot from range — strafe and dash (Q) to dodge arrows"
   SABLE (east chamber): "Those ones are wearing armour. Fire rolls off it, but lightning goes straight through."
   *First brazier lit:* `BANNER` BRAZIER LIT (1/3). The flames take Kael back to a birthday cake → **MEMORY II: MIRA'S BIRTHDAY**.
   KAEL: "Seven candles... Mira's birthday. She made me promise I'd never leave her."
   SABLE: "You zoned out on me, slinger. You good?"
   KAEL: "I'm remembering. Keep moving."
   VESTA: "Sensor one is hot. The heat is drawing them in. Expect company."
   SABLE (2/3): "Two down. Keep them burning."
   VESTA (3/3): "Thermal lock released. The gate is rising."
3. **Objective: Enter the Great Hall.** `BANNER` THE SEALED GATE OPENS
   SABLE: "Something big is pacing behind that gate. I can feel it through the floor."
4. **Objective: Destroy the Warden of the Ossuary.** Boss bar: *Grave Brute — Warden of the Ossuary.*
   VESTA: "A Brute: a Turned that kept on growing. When it lowers its head, it charges. Make it hit a wall."
5. **Objective: Escape through the river tunnel.**
   SABLE: "That was fun. What's next?"
   VESTA: "One more signal. Pod 03: Dr. Oren Hale, out past the Rotwood marsh. He helped design your gauntlets."
   VESTA: "He also spent two years at Halcyon Biotech studying the Lazarus Serum. If anyone can undo it, it is him."
   KAEL: "Then we find him. The river runs out to Rotwood. Go."

**[Outro]** Black water takes you both, and the current drags you out of the dark. Sable surfaces laughing:
"Still alive, slinger?"

---

### CHAPTER III: ROTWOOD
*The Drowned Marches. Night, moonlight, green karma mist, black water.*

**[Intro card]**
> The river spits you and Sable out into Rotwood. Before the serum this was farmland. Now the karma pools here like floodwater, and the land is rotting from it.
> Halcyon Biotech built a field station in these marshes to study the first Turned. Pod 03 was moved there, along with the man inside it.
> Dr. Oren Hale: the geneticist who designed your gauntlets, and who once believed in the Lazarus Serum.

1. **Objective: Wake Pod 03 — Dr. Oren Hale** (becomes "Clear the field station" when Turned nest around it).
   SABLE: "This place stinks of karma. I can feel it buzzing on my teeth."
   VESTA: "The field station is to the west. Pod 03 is still drawing power."
   SABLE: "Mind the water, Kael. Things are lying in the shallows."
   SABLE: "They're nesting around his pod. Clear them out before we crack it open."
   VESTA: "Thawing Pod 03. Dr. Hale's vitals are... acceptable, for his age."
   OREN: "Sable. And... Kael? Kael Arden. My God. You have your father's face."
   KAEL: "You knew my father?"
   OREN: "Daniel Arden was my lab partner for nine years. We built SLINGER together. How long was I under?"
   KAEL: "Twelve years. The serum turned everyone who took it. The world is on fire."
   OREN: "Twelve... And Daniel? Your mother?"
   KAEL: "I don't know. I can't remember. Everything after my sister's seventh birthday is just... gone."
   OREN: "Then let me give you something back. The night it started, Daniel ran home to get you. All of you."
   → **MEMORY III: THE OUTBREAK**
   KAEL: "I remember. Dad ran us to the lab through a burning town. Mom carried Mira's shoes the whole way."
   OREN: "And I sealed your pods myself. I flagged the Lazarus trials twice, Kael. They buried my reports and shipped it anyway."
   OREN: "I have a lot to answer for. But a serum is just a sequence. Sequences can be reversed."
   OREN: "I need samples first. Fresh, concentrated, full of whatever the karma has done to it."
   VESTA: "Dr. Hale's graft data is synced. Every gauntlet runs steadier now."
   `BANNER` GAUNTLET UPGRADE / Oren's graft data steadies every gauntlet in the squad (a per-chapter upgrade for every player, whatever their theme)
   `HINT` "Oren supports you with a med drone: when you're hurt, it drops med packs."
2. **Objective: Harvest the Blight Hearts (0/3).**
   OREN: "Feel the ground pulsing? Those are Blight Hearts: the karma condensed into living tissue. They breed Creepers."
   OREN: "Burst them and my drone will sample what's left. Three should be enough to map the mutation."
   `HINT` "Hearts are weak to Ember. Wraiths are weak to Storm."
   SABLE: "Wraith! They fade in and out. Hit them when they're solid, and my lightning pins them in place."
   OREN (1): "Sample one secured. The tissue is still... thinking. Fascinating. Horrible."
   OREN (2): "Sample two. The mutation is consistent. It's the serum, amplified by karma."
   OREN (3): "Third sample. That's all I need. Get clear of the swamp."
3. **Objective: Cross the Drowned Bridge.**
   OREN: "I have the samples. And they tell me something I didn't want to know."
   OREN: "The karma rewrote the serum inside every host. To reverse it I need the original strain, unmutated."
   OREN: "Only one body carries it: Patient Zero. Aldous Osric, chairman of Halcyon, took the very first dose. His castle is across the bridge."
   SABLE: "So we walk in, take a blood sample from the man who ended the world, and walk out. Easy."
   `BANNER` AMBUSH. SABLE: "Archers on the far bank! Keep moving!"
4. **Objective: Reach the gates of Castle Osric.**
   KAEL: "Castle Osric. Twelve years, and he never left."

**[Outro]** The great doors of Castle Osric groan open at your touch, as if you were expected. Somewhere above,
Patient Zero is waiting.

---

### CHAPTER IV: PATIENT ZERO
*Castle Osric. Blood-red sky, a karma vortex spiralling into the keep, lightning.*

**[Intro card]**
> Lord Aldous Osric was the chairman of Halcyon Biotech. He took the first dose of the Lazarus Serum, a year before anyone else.
> It did not kill him. Twelve years of the world's karma have been pouring into him instead, and the sky above his keep has torn open.
> Oren needs one sample of his blood. The original strain. The key to everything.

1. **Objective: Storm the courtyard of Castle Osric.** `BANNER` THE GARRISON RISES
   SABLE: "Look at that sky. The storm up there isn't weather. It's him."
   OREN: "The karma is spiralling into the keep. Every Turned within a hundred miles is feeding him."
   KAEL: "Then we cut the line."
2. **Objective: Shatter the Karma Pylons (0/2).**
   OREN: "Halcyon built those pylons to store the serum's by-product. Now they're shielding the keep. Break them."
   SABLE: "Lightning cracks crystal best. Trust me."
3. **Objective: Enter the throne hall.** `BANNER` THE BARRIER FALLS
   OREN: "Barrier's down. Kael, I need him weakened, not vaporised. Bring him down and my drone takes the sample."
   SABLE: "And I'll be on the roof with the biggest storm you've ever seen. Go."
4. **Objective: Defeat Patient Zero.** Boss bar: *Patient Zero — Lord Aldous Osric.*
   PATIENT ZERO: "A SLINGER. Halcyon's little fire soldier. I signed the cheque that built you."
   PATIENT ZERO: "I was promised eternity. Instead I got the world's suffering. All of it. And I learned to drink it."
   OREN: "That crown is a karma conduit. Break him down, Kael!"
   *At 66% health:* `BANNER` PATIENT ZERO IS SHIELDED / Shatter the Karma Wards to break his shield.
   PATIENT ZERO: "You think fire frightens me? I have drunk the suffering of the whole world!"
   *At 33%:* PATIENT ZERO: "Kneel, soldier. Halcyon made us both."
   *Dying:* PATIENT ZERO: "No... It was supposed to... make us... immortal..."
   KAEL: "His karma... it's pouring out of the crown, into the gauntlets. I can see—"
   → **MEMORY IV: THE PODS**
5. **Objective: Release the cure.**
   KAEL: "I remember all of it now. Mom. Dad. Mira in the pod next to mine. I promised her."
   OREN: "Sample secured. Original strain, uncorrupted... I can read the whole sequence."
   OREN: "Synthesis running. Reversal compound is stable. Everyone, gauntlets up. Push it through together, every element at once."
   SABLE: "Into the clouds. Every drop of rain from here to the coast."
   SABLE: "Look up, slinger."
   `BANNER` THE CURE FALLS. *Rain. The red sky clears, fires die, the vortex collapses.*
   OREN: "It's working. The karma readings are falling. Ninety... seventy... forty..."
   VESTA: "Surface karmic index: twelve percent and dropping. The fires are going out."
   KAEL: "Twelve years asleep... and I get to see this."
   OREN: "Kael. This compound will stabilise Mira's graft. We can bring her out of medical hold."
   → **EPILOGUE: REUNION** (section 7), then the ending card.

---

## 7. The memories (cinematic flashbacks)

Memories are third-person cinematics with warm, golden, slightly desaturated grading, film grain, a soft
vignette, a title card ("MEMORY · I") and a caption. They transition in and out with a burn/white bloom.
They can be skipped by holding Space. Characters are stylised figures; the younger Kael and Mira age across
the memories.

### MEMORY I: HOME — *Greyhollow · twenty-two years ago* (Kael 11)
*Trigger: touching the swing in Chapter I.*
A sunny street of houses. Kael plays football with his friends Tomás and Ben. Mom calls from the porch. Dad
comes home carrying a newborn.
TOMÁS: "Kael! Pass it, pass it!" · KAEL (11): "Watch this one!" · BEN: "No fair! You always score!"
MOM: "Kael! Come inside, sweetheart! Your dad's home, and he brought someone to meet you!"
KAEL (11): "Coming!"
DAD: "Kael, meet Mira. Your little sister." · KAEL (11): "She's so small... Hi, Mira."
MOM: "You're a big brother now. That means you look after her. Always."
KAEL (11): "I will. Always. I promise."
KAEL (present, V.O.): "This street... this was home. Mira. Her name is Mira. She's my sister."

### MEMORY II: MIRA'S SEVENTH BIRTHDAY — *fifteen years ago* (Kael 18, Mira 7)
*Trigger: lighting the first brazier in Chapter II (fire → candle flames).*
A warm kitchen at night. Mira on a stool before a cake with seven candles; the family photo on the wall.
MOM & DAD: "♪ Happy birthday, dear Mira... happy birthday to you! ♪"
MOM: "Make a wish, sweetheart."
MIRA (7): "I wish... I wish Kael never, ever goes away!"
KAEL (18): "Hey, you're supposed to keep wishes secret, squirt."
MIRA (7): "Then promise! Promise you'll never leave me."
KAEL (18): "...I promise. Now blow, before the candles melt."
DAD: "That's my girl!"
KAEL (V.O.): "Seven candles. I promised her I would never leave." / "...And she's still asleep in pod fourteen, waiting for me."

### MEMORY III: THE OUTBREAK — *the night of the outbreak · twelve years ago* (Kael 21, Mira 10)
*Trigger: Oren's story after he wakes in Chapter III.*
The living room at night; a TV news report; screams and fire outside the window. Dad bursts in. They run.
NEWS: "...violent reactions in every city that received the Lazarus Serum. Authorities urge everyone to stay indoors and lock their—"
MIRA (10): "Kael... what's happening out there?" · KAEL (21): "I don't know. Stay close to me, okay?"
DAD: "Kael! Get your sister. We're going to the lab, right now!"
KAEL (21): "Dad, what's going on? The whole street is screaming!"
DAD: "The serum is turning people. Oren Hale and I built something that can keep you both safe. Project SLINGER. There's no time."
MOM: "Shoes on, baby. Hold your brother's hand, and don't let go."
MIRA (10): "Don't let go, Kael." · KAEL (21): "Never." *(They hold hands.)*
KAEL (V.O.): "Dad worked with Oren. That night he ran us to the lab through a burning town."

### MEMORY IV: THE PODS — *Halcyon Lab 7 · the night the world fell*
*Trigger: Patient Zero's karma flows into Kael's gauntlets as he dies (Chapter IV).*
Kael and Mira lie in neighbouring pods; Mom and Dad stand over them. The kids reach for each other across the
gap. The canopies close; frost creeps over the glass.
MOM: "Shh. It's alright, sweetheart. It's just like falling asleep."
KAEL (21): "Come with us, Mom. Please."
DAD: "The graft only takes in the young, son. Your mother and I will be right here when you wake up."
MIRA (10): "Kael? Kael, I'm scared."
KAEL (21): "I'm right here, Mira. When we wake up, I'll find you. I promise."
MOM: "We love you both. So much." · DAD: "Sleep now."
KAEL (V.O.): "They never came back for us. But I'm keeping that promise."

### EPILOGUE: REUNION — *Halcyon Lab 7 · three days after the rain* (present day)
*Trigger: completing Chapter IV.*
The cryo bay, now calm and green, rain light through the shaft. VESTA, Tink and Oren watch. Pod 14's
canopy rises. Mira sits up, groggy. Kael kneels; she reaches for him.
VESTA: "Karmic index: four percent and falling. Her graft has stabilised, Kael."
OREN: "Go on. It should be you."
MIRA: "...Kael?" · KAEL: "Hey, squirt."
MIRA: "You look tired. Did you... did you find me?"
KAEL: "I promised, didn't I?"
MIRA: "Where are Mom and Dad?"
KAEL: "We'll find out. Together. Come on. It's raining outside."
TINK: "Welcome back, pod fourteen! I kept it warm!"

### Ending card — "Epilogue: Let it rain"
> It rained for three days. Wherever the cure fell, the Turned lay down, and some of them, the ones the karma
> had not eaten all the way through, woke up as themselves.
> The karma thinned like smoke after a fire. The fires went out. In spring the fields around Greyhollow came up green.
> The lab became a hospital, and then a town. Mira tells everyone you snore. Oren is still working on the
> second batch. Sable still calls you slinger.
> Two names are still on Oren's list: Daniel and Elena Arden. You promised Mira you would find them. So far,
> you have kept every promise you ever made her.

**Sequel hook:** the parents' fate.

---

## 8. Gameplay systems

### Controls
| Input | Action |
|---|---|
| W A S D | Move |
| Mouse | Aim |
| Left click (hold) | Primary cast |
| Right click | Secondary cast (costs Mana; hold to charge with Frost) |
| 1 / 2 / 3 or mouse wheel | Ember / Storm / Frost |
| F | **Wrath**: area blast when the ring is full (charged by kills) |
| Q | Dash · Shift: sprint · Space: jump · E: interact · Esc: pause |

### Player
- **Health 100**, **Mana 100** (regenerates ~14/s). Health packs and mana pickups drop from enemies.
- **Wrath** meter 0–100, filled by kills. At 100, press F for a 13 m nova that damages and knocks back
  everything (element-flavoured: burn / freeze / stun), with a screen shockwave.
- **Unstable fire (Prologue only):** without the gauntlets, Ember sprays wide, builds **heat**, and burns Kael
  if held too long (crosshair turns red). Claiming the gauntlets makes aim true and stops self-burn.

### Elements
| Element | Source | Primary | Secondary | Strong against |
|---|---|---|---|---|
| **Ember** (orange) | Chosen at the altar (Vanguard) | Ember Bolts: rapid alternating-hand fire bolts that burn | **Fireball**: explosive, 30 Mana | Flesh: Turned, Raveners, Brute, Blight Hearts |
| **Storm** (blue) | Chosen at the altar (Conductor) | **Arc**: chain lightning that jumps between foes | **Thunderclap**: close-range burst, 25 Mana | Wraiths, crystal (pylons, wards), armour |
| **Frost** (cyan) | Chosen at the altar (Warden) | **Ice Shards**: piercing, slowing | **Frost Lance**: hold to charge, pierces and freezes, 35 Mana | Bone: Bonewalkers, Bone Knights |

### Companions
- **VESTA:** guide drone, always present. **Tink:** maintenance drone, comic relief.
- **Sable** (from Ch. II): fights from the galleries with lightning strikes on your targets.
- **Oren** (from Ch. III): a med drone that drops health packs when you're hurt; it also samples Blight
  Hearts and Patient Zero.

### Difficulty
| Mode | Damage taken | Enemy HP |
|---|---|---|
| Story | ×0.45 | ×0.7 |
| Slinger (normal) | ×1.0 | ×1.0 |
| Nightmare | ×1.5 | ×1.35 |

### Enemies
| Enemy | Description | HP | Behaviour | Weak to |
|---|---|---|---|---|
| **Turned** | Shambling serum victim | 70 | Melee | Ember |
| **Ravener** | Fast, feral Turned | 45 | Sprinting melee | Ember |
| **Bonewalker** | Risen skeleton archer | 45 | Ranged (arrows), keeps distance | Frost |
| **Bone Knight** | Armoured skeleton | 100 | Heavy melee, 80% armour | Frost (Storm pierces armour) |
| **Creeper** | Swollen karma blight sac | 35 | Rushes you and explodes (40 dmg, 4.6 m) | Kill at range |
| **Wraith** | Phasing spirit | 60 | Fades in and out | Storm (pins it) |
| **Blight Heart** | Pulsing karma tissue | 480 | Static, breeds Creepers | Ember |
| **Karma Pylon / Ward** | Crystal shield generators | 650 / 240 | Static | Storm |
| **Trial Sigil** | Target in the Trial of Precision | 34 | Static | — |
| **Grave Brute** (boss, Ch. II) | A Turned that kept growing | 560 | Charges when its head lowers; stun it into walls | Ember |
| **Patient Zero** (final boss) | Lord Aldous Osric, karma-bloated, crowned | 4200 | 3 phases; summons more each phase; shielded at 66% and 33% until Karma Wards are destroyed; faster in phase 3 | Break the crown/wards |

---

## 9. Presentation

### Art direction
- **Overall:** "an illuminated reliquary": soot black, bone ivory, ember orange. Fire is the brightest
  thing on screen. Cinematic post-processing: bloom, colour grade, vignette, film grain, chromatic aberration.
- **Prologue / Lab 7:** clean, modern-meets-earthly research lab. Glossy pale floor, mushroom-shaped light
  pillars with glowing two-tier discs, radial ring of horizontal capsule pods with hydraulic canopies, glass
  partitions, planters and trees, a big circular vault door. Turns alarm-red during the breach.
  *(A redesign of the lab is planned; this section will be updated.)*
- **Ch. I Greyhollow:** dusk-red sky, burning timber houses, falling ash and embers, cobbled square, chapel and
  bell tower, graveyard.
- **Ch. II Ossuary:** dark bone-walled catacombs lit by braziers, dust motes, galleries, a great hall.
- **Ch. III Rotwood:** moonlit marsh, green karma mist and fireflies, black water, rotting farmland,
  Halcyon field station, drowned bridge.
- **Ch. IV Castle Osric:** blood-red sky, swirling karma vortex over the keep, lightning, a courtyard,
  crystal pylons, the throne hall. Turns to grey rain and clearing skies when the cure falls.
- **Memories:** golden, warm, soft, nostalgic: a sunny street, a lamp-lit kitchen, a burning night town,
  frosted pods.

### First-person hands
Procedurally modelled arms with articulated fingers, bracers with glowing runes, palm orbs, and procedural
animation (idle breathing, bob, sway, cast recoil, charge pose, element-switch dip, Wrath pose, inspect
pose). In the Prologue the forearms are bare and fire licks up the skin.

### HUD (gauntlet-projected, holographic)
Objective panel top-left (types itself out), compass top-centre, circular minimap top-right, segmented
Life/Mana bars bottom-left, element orbs and the Wrath ring bottom-right, centre kept clear for aiming.
Speaker-tagged subtitles colour-coded per character, chapter location card when play begins, big
banners for milestones, boss bar. Corner brackets and scanlines are tinted in the current element's colour;
switching element makes the HUD glitch briefly.

### Screen effects
Heat-haze warp at the screen edges when near a boss, when Wrath is ready, or at low health; a radial
shockwave when Wrath fires; digital glitch slices on heavy hits; red damage vignette; memory flashes.

### Audio
Procedural Web Audio: music that intensifies with combat, positional SFX, hydraulic hisses for pods and the
vault door, heartbeats in the wake-up, bells, thunder in Ch. IV, chimes for memories.
Voice acting is not recorded yet; all dialogue is subtitled.

### Menus
Title screen over a live 3D backdrop, difficulty select, chapter select (replay any unlocked chapter),
settings (volume, music, mouse sensitivity, field of view, quality, FPS counter), controls, chapter intro cards with typewriter text,
pause, death ("You have fallen" with random lines), chapter-complete stats, epilogue card.

---

## 10. Technical overview (for code-aware AIs)

- **Stack:** JavaScript ES modules + Three.js, bundled with esbuild into one IIFE (`dist/game.js`). A fully
  self-contained single file build (`slinger.html`) also exists. No external assets: geometry, textures,
  and audio are all generated in code.
- **Build:** `npx esbuild src/main.js --bundle --format=iife --minify --outfile=dist/game.js && cp index.html dist/index.html`
- **Key files:**
  - `src/main.js` (game loop, states: loading / menu / intro / playing / paused / dead / complete / memory)
  - `src/engine/` (renderer + post-processing shader, input, procedural audio, materials, textures, particles, lights, fx)
  - `src/player/` (`player.js` movement and health, `hands.js` first-person arms, `spells.js` casting, `elements.js`)
  - `src/enemies/` (`enemies.js` AI and stats, `models.js` procedural enemy models)
  - `src/levels/` (`ch0.js`–`ch4.js` level builds and scripted steps, `pods.js` cryo pods + teammates, `common.js` loader)
  - `src/game/` (`director.js` objective/step runner and dialogue queue, `cine.js` cinematic camera,
    `memory.js` memory flashback scenes, `drones.js` VESTA and Tink)
  - `src/ui/` (`hud.js`, `menus.js`, `minimap.js`), `index.html` (all CSS and DOM)
- **Level script format:** each chapter exports `{ id, num, label, title, place, intro[], elements[], team[], env{}, build(L), setup(D), steps[], outro }`.
  Each step has `text` (objective), `marker`, `checkpoint`, `start(D)`, `update(D, dt)` (return true to
  advance), `finish(D)`. Dialogue uses `D.say(who, text, seconds)`; tips `D.hint()`; titles `D.banner()`.

---

## 11. Glossary

- **The Turned:** people mutated by the serum. **Karma / karmic energy:** pooled suffering that rots the world.
- **Graft:** the gene rewrite that gives an element. **Gauntlets:** regulate a graft.
- **SLINGER:** the project, and what its soldiers are called. **Wrath:** Kael's ultimate nova.
- **Medical hold:** a pod that won't release its occupant because the graft is unstable (Mira).
- **Lab 7:** Halcyon's lab under Greyhollow, where the game begins and ends.

---

## 12. Open threads / ideas for future work

- Daniel and Elena Arden's fate (sequel).
- Commander Reyes (Sable's commander, mentioned once).
- Other SLINGER pods and grafts (water graft Jun failed; others may exist).
- Lab 7 visual redesign (in progress).
- Voice acting, recorded music, hand-made 3D assets.

## Co-op squad (decided 2026-12-08)
Five sleepers, one per pod slot (centre first). Stories are not tied to roles; everyone picks a role at the altar.
Kael Arden (Pod 01, centre), Sgt. Sable Okafor (Pod 02), Dr. Oren Hale (Pod 03), Nadia Reyes (Pod 04), Wren Calloway (Pod 05).
Solo/dev play is Kael. In the prologue each player hears their own wake call, VESTA's introduction, their own line at Mira's pod
and their own memory flash (voice + reaction); shared lines stay in sync. Lines live in src/player/characters.js.
