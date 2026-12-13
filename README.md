# Lantern Line — Barisan Lentera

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
