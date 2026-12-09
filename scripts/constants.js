export const MOD = "dungeondraft-tiles";

/** Text from the language file (lang/en.json and others), with {name} filled in from data. */
export const tr = (k, data) => (data ? game.i18n.format(`DDTILES.${k}`, data) : game.i18n.localize(`DDTILES.${k}`));
