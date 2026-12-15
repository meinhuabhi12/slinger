## 2026-12-14 12:21Z · build · 5v5 stress (gameplay 62)

tools/tests/stress-5v5.mjs: 5v5 Last Dose on cinderworks, 9 scripted players fighting non-stop (shots, blasts, Q/F, serums; Life 20000 so nobody dies and the fight never stalls) + this headless client watching the fight from its spawn; 15 s per quality. SwiftShader: compare runs, not devices.

| Quality | Draw calls | Triangles | Avatars shown | CPU frame avg / p95 ms | update / render ms | Net avatars ms | Pvp ms | fx ms | live % | Server CPU % | Down KB/s (me / max / all) | Snapshot B x /s |
|---|---|---|---|---|---|---|---|---|---|---|---|---|
| medium | 227 | 76926 | 9/9 | 3.74 / 5.8 | 0.77 / 2.97 | 0.03 | 0.14 | 0.06 | 100 | 3.3 | 23.1 / 23.1 / 226.4 | 660 x 15.8 |
| low | 123 | 48871 | 9/9 | 2.76 / 3.9 | 0.49 / 2.27 | 0.03 | 0.08 | 0.04 | 100 | 2.3 | 22.2 / 22.2 / 216.9 | 653 x 15.9 |

Fight over the whole run: 1497 shots sent, 517 hits, fx seen {"shot":1316,"blast":51,"q":25}.

Page errors: 0
