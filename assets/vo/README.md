# Voice-overs (ElevenLabs, model eleven_v4, one take each)
Mono 32 kbps mp3, silence trimmed. `src/pvp/vo-data.js` embeds them as base64 so the single-file build needs no extra requests.

| File | Line | Voice (voice_id) |
|---|---|---|
| match_start, round_start, serum, round_won, victory, defeat, tree | announcer lines | The Captain (ipJIifBN5f9YEZWCHUUq) |
| sable | "Told you, slinger." | Seraphina (mJiaxdei54CMciYXeCtS) |
| oren | "Fascinating. And terrible." | Damon (86HxOo7QpEe9U8jDOGB9) |
| nadia | "One down. Stay sharp." | Aurora (36vXZVpHB6kztsgZIQYZ) |
| wren | "Got you!" | Ananya (PYRaAAjVbDEj4aaaEcjn) |

Not generated yet (ElevenLabs was busy): `round_lost` ("Round lost.", Captain) and `kael` ("I'm not running.", Matthias WEf7kjzKi6cxFyGIKpvg).
To add: drop the mp3 in this folder, add its base64 to `src/pvp/vo-data.js`; the code already plays them when present.
