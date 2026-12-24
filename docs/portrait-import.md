# Bulk portrait import

Place your own character portraits inside public/heroes/ in folders named
pokemon, dragon-ball, naruto, ben-10, marvel, star-wars, middle-earth or invincible.

Use one WebP, PNG, JPG, JPEG or AVIF per character. For existing characters use
the exact ID from docs/missing-portraits.md or the display name. Existing
public/heroes/<id> files take priority. A new display name such as
marvel/Test Pilot.jpg creates a card with default Rare rarity and repeatable
generated stats. Check spelling to avoid accidental new cards. Keep filenames
stable so saved cards retain their IDs. Removing a file removes its generated
card on the next import. For manual stats use shared/data/custom-heroes.ts.

Run npm run images:manifest and restart the game server. Both npm run dev
and npm run build also refresh the catalog automatically. Run npm run
images:contact-sheet to refresh the visual index. Check that each image
opens correctly, since the importer indexes filenames without decoding files.
