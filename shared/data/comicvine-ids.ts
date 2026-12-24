/**
 * Exact pinned Comic Vine character IDs (4005-<id>) for our core 34 heroes.
 * Matching is done by exact resource ID — never name search alone.
 *
 * Verify any character visually via `npm run images:contact-sheet` before shipping.
 * To override an image with your own licensed file, simply place:
 *   public/heroes/<heroId>.webp
 *   public/heroes/<heroId>-thumb.webp (optional)
 */
export const COMIC_VINE_CHARACTER_IDS: Record<string, number> = {
  // Marvel
  hulk: 2267,
  'iron-man': 1455,
  thor: 2268,
  'spider-man': 1443,
  thanos: 7607,
  'doctor-strange': 1456,
  'black-widow': 3200,
  'scarlet-witch': 1466,
  'captain-america': 1442,
  loki: 4324,

  // Star Wars
  'darth-vader': 14507,
  yoda: 44767,
  'luke-skywalker': 14492,
  'boba-fett': 41775,
  'ahsoka-tano': 55712,
  palpatine: 44771,
  mando: 162165,
  'obi-wan': 44768,

  // Middle-earth
  gandalf: 48204,
  sauron: 48215,
  aragorn: 48206,
  legolas: 48209,
  balrog: 52513,
  galadriel: 48224,
  gimli: 48210,
  'witch-king': 52512,

  // Invincible
  invincible: 21506,
  'omni-man': 21507,
  'atom-eve': 21508,
  'battle-beast': 42082,
  thragg: 72110,
  'allen-the-alien': 21512,
  'rex-splode': 21510,
  robot: 21509,
};
