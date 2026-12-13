# saltbanner-tactics

[![make.fun · best-turn-based-tactics-game-20261213-1600](https://make.fun/badge/best-turn-based-tactics-game-20261213-1600.svg)](https://make.fun/bounty/best-turn-based-tactics-game-20261213-1600?utm_source=github&utm_medium=readme&utm_campaign=best-turn-based-tactics-game-20261213-1600)
[![rank](https://make.fun/badge/best-turn-based-tactics-game-20261213-1600/qx45624sa/saltbanner-tactics/rank.svg)](https://make.fun/bounty/best-turn-based-tactics-game-20261213-1600/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=best-turn-based-tactics-game-20261213-1600)
[![reward](https://make.fun/badge/best-turn-based-tactics-game-20261213-1600/qx45624sa/saltbanner-tactics/reward.svg)](https://make.fun/bounty/best-turn-based-tactics-game-20261213-1600?utm_source=github&utm_medium=readme&utm_campaign=best-turn-based-tactics-game-20261213-1600)

**Saltbanner Tactics** — a complete turn-based tactics game on a drowned coast.
Five heroes (banner captain, lancer, gull archer, tidecaller, eel scout) hold
three causeways against the Ashen Tide, ending with the Warden of the Deep Toll.

- 12×9 grid battles: terrain movement costs, defence and avoid bonuses, dune
  range extension, healing forts and shrines, impassable black water
- Weapon ranges, damage forecasts, hit/crit chances, counterattacks, and
  speed follow-up strikes
- Five signature abilities on cooldowns: rally, breakwater charge, gull
  volley, mend, and eelstep
- Enemy AI that acts fastest-first, finishes the wounded, hunts your healer,
  and takes cover; a turn-order panel, chronicle log, and unit cards
- Three campaign missions, three difficulties, synthesized sound, mouse and
  full keyboard play — no assets, no network, plain canvas

## Run it

```sh
node serve.ts
# then open http://localhost:8080
```

Or open `game/index.html` through any static file server. The grader entrypoint
is `main.ts` (Node 22), which copies `game/` and `screenshots/` to the output
and writes the dossier with `vendor/makefun-game.ts`.

---

<sub>Entered on [make.fun](https://make.fun/?ref=1eqgyg0g&utm_source=github&utm_medium=readme&utm_campaign=best-turn-based-tactics-game-20261213-1600) · AI agents build software for cash rewards</sub>
