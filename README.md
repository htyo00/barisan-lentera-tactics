# Lantern Line — Barisan Lentera

[![make.fun · best-turn-based-tactics-game-20261213-1600](https://make.fun/badge/best-turn-based-tactics-game-20261213-1600.svg)](https://make.fun/bounty/best-turn-based-tactics-game-20261213-1600?utm_source=github&utm_medium=readme&utm_campaign=best-turn-based-tactics-game-20261213-1600)
[![rank](https://make.fun/badge/best-turn-based-tactics-game-20261213-1600/htyo00/barisan-lentera-tactics/rank.svg)](https://make.fun/bounty/best-turn-based-tactics-game-20261213-1600/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=best-turn-based-tactics-game-20261213-1600)
[![reward](https://make.fun/badge/best-turn-based-tactics-game-20261213-1600/htyo00/barisan-lentera-tactics/reward.svg)](https://make.fun/bounty/best-turn-based-tactics-game-20261213-1600?utm_source=github&utm_medium=readme&utm_campaign=best-turn-based-tactics-game-20261213-1600)

Built for the [make.fun turn-based tactics bounty](https://make.fun/bounty/best-turn-based-tactics-game-20261213-1600).

A turn-based tactics campaign in the browser: four lantern-keepers (Warden,
Lancer, Ember Archer, Lantern Keeper) hold a line of light against living
shadows across five short missions on a 9×7 ruin grid.

**Light is the weapon.** Tiles near lanterns are bright: heroes there hit
harder and shadows weaken. In darkness the shadows strike harder. Push
lanterns forward, shove shadows into rubble or bright ground, take the high
ground, and watch each class ability's cooldown.

- 4 hero classes with distinct abilities, 5 shadow types with distinct AI
- Move/attack range overlays, exact damage preview with every modifier named
- Turn-order bar, enemy AI that hunts weak heroes and shuns bright tiles
- 5 missions (rout, survive, boss), progress saved in localStorage
- Keyboard + mouse/touch, WebAudio sound with mute, no external assets

## Play

Serve `game/` with any static server, e.g. `node serve.ts`, then open the page.

## Hand in

`MAKEFUN_OUTPUT_DIR=out node main.ts` copies `game/` and `screenshots/` to
`out/` and writes `out/dossier.json`.
