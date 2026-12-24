import type { Alignment, Hero, Rarity } from '../types';

type SwSpec = [
  id: string,
  name: string,
  alias: string,
  alignment: Alignment,
  rarity: Rarity,
  role: string,
  species: string,
  stats: [number, number, number, number, number, number],
  accent: string,
  accentSecondary: string
];

/**
 * Star Wars — 50 curated characters (original 8 IDs preserved + 42 added).
 */
const STAR_WARS_SPECS: SwSpec[] = [
  // Original 8
  ['darth-vader', 'Darth Vader', 'Anakin Skywalker', 'Villain', 'legendary', 'Vanguard', 'Human (Cyborg)', [82, 86, 66, 90, 96, 94], '#ef4444', '#0f172a'],
  ['yoda', 'Yoda', 'Grand Master', 'Hero', 'ultra', 'Mystic', 'Unknown', [96, 42, 90, 68, 96, 96], '#4ade80', '#14532d'],
  ['luke-skywalker', 'Luke Skywalker', 'Jedi Master', 'Hero', 'epic', 'Duelist', 'Human', [78, 52, 78, 68, 90, 92], '#22c55e', '#38bdf8'],
  ['boba-fett', 'Boba Fett', 'Mandalorian Bounty Hunter', 'Anti-Hero', 'common', 'Hunter', 'Human Clone', [74, 36, 60, 64, 54, 88], '#15803d', '#dc2626'],
  ['ahsoka-tano', 'Ahsoka Tano', 'Fulcrum', 'Hero', 'rare', 'Skirmisher', 'Togruta', [78, 40, 84, 62, 82, 94], '#f97316', '#38bdf8'],
  ['palpatine', 'Emperor Palpatine', 'Darth Sidious', 'Villain', 'secret', 'Mastermind', 'Human', [98, 32, 72, 70, 98, 88], '#a855f7', '#1e1b4b'],
  ['mando', 'The Mandalorian', 'Din Djarin', 'Hero', 'common', 'Protector', 'Human', [70, 38, 58, 76, 52, 84], '#94a3b8', '#38bdf8'],
  ['obi-wan', 'Obi-Wan Kenobi', 'General Kenobi', 'Hero', 'epic', 'Defender', 'Human', [84, 44, 72, 70, 88, 95], '#0ea5e9', '#1e293b'],

  // +42 Star Wars characters (Total 50)
  ['sw-anakin', 'Anakin Skywalker', 'Chosen One', 'Hero', 'legendary', 'Vanguard', 'Human', [74, 76, 82, 78, 96, 94], '#38bdf8', '#1e3a8a'],
  ['sw-mace-windu', 'Mace Windu', 'Master of Vaapad', 'Hero', 'ultra', 'Duelist', 'Human', [84, 64, 80, 74, 92, 98], '#a855f7', '#1e1b4b'],
  ['sw-darth-maul', 'Darth Maul', 'Shadow Collective', 'Villain', 'epic', 'Assassin', 'Zabrak', [72, 66, 84, 78, 82, 94], '#dc2626', '#18181b'],
  ['sw-count-dooku', 'Count Dooku', 'Darth Tyranus', 'Villain', 'epic', 'Duelist', 'Human', [90, 48, 70, 62, 88, 94], '#dc2626', '#334155'],
  ['sw-grievous', 'General Grievous', 'Droid General', 'Villain', 'rare', 'Bruiser', 'Kaleesh Cyborg', [74, 78, 76, 76, 46, 92], '#cbd5e1', '#16a34a'],
  ['sw-qui-gon', 'Qui-Gon Jinn', 'Jedi Master', 'Hero', 'rare', 'Mystic', 'Human', [86, 52, 66, 66, 82, 88], '#22c55e', '#78350f'],
  ['sw-han-solo', 'Han Solo', 'Millennium Falcon', 'Hero', 'common', 'Marksman', 'Human', [78, 36, 58, 52, 34, 80], '#92400e', '#1e293b'],
  ['sw-leia-organa', 'Leia Organa', 'General Organa', 'Hero', 'rare', 'Leader', 'Human', [90, 32, 54, 52, 64, 74], '#e2e8f0', '#38bdf8'],
  ['sw-chewbacca', 'Chewbacca', 'Wookiee Warrior', 'Hero', 'common', 'Bruiser', 'Wookiee', [64, 82, 48, 78, 36, 82], '#a16207', '#451a03'],
  ['sw-r2-d2', 'R2-D2', 'Astromech Droid', 'Hero', 'common', 'Support', 'Droid', [92, 22, 42, 68, 48, 50], '#2563eb', '#e2e8f0'],
  ['sw-c-3po', 'C-3PO', 'Protocol Droid', 'Hero', 'common', 'Support', 'Droid', [88, 16, 24, 34, 20, 18], '#eab308', '#475569'],
  ['sw-lando', 'Lando Calrissian', 'Baron Administrator', 'Hero', 'common', 'Trickster', 'Human', [82, 34, 56, 48, 32, 70], '#38bdf8', '#eab308'],
  ['sw-rey', 'Rey Skywalker', 'Jedi', 'Hero', 'epic', 'Vanguard', 'Human', [76, 54, 78, 68, 92, 86], '#facc15', '#38bdf8'],
  ['sw-kylo-ren', 'Kylo Ren', 'Ben Solo', 'Villain', 'epic', 'Vanguard', 'Human', [74, 70, 74, 76, 90, 86], '#dc2626', '#18181b'],
  ['sw-finn', 'Finn', 'FN-2187', 'Hero', 'common', 'Skirmisher', 'Human', [66, 46, 62, 58, 40, 78], '#64748b', '#1e293b'],
  ['sw-poe-dameron', 'Poe Dameron', 'Black Leader', 'Hero', 'common', 'Skirmisher', 'Human', [78, 38, 74, 50, 34, 76], '#f97316', '#18181b'],
  ['sw-grogu', 'Grogu', 'The Child', 'Hero', 'rare', 'Mystic', 'Unknown', [62, 16, 36, 56, 86, 28], '#4ade80', '#92400e'],
  ['sw-cad-bane', 'Cad Bane', 'Bounty Hunter', 'Villain', 'rare', 'Marksman', 'Duros', [84, 42, 70, 56, 44, 88], '#38bdf8', '#78350f'],
  ['sw-rex', 'Captain Rex', 'CT-7567', 'Hero', 'rare', 'Leader', 'Human Clone', [82, 48, 64, 66, 38, 90], '#2563eb', '#e2e8f0'],
  ['sw-cody', 'Commander Cody', 'CC-2224', 'Hero', 'common', 'Tactician', 'Human Clone', [80, 48, 60, 64, 36, 86], '#f97316', '#e2e8f0'],
  ['sw-thrawn', 'Grand Admiral Thrawn', 'Mitth\'raw\'nuruodo', 'Villain', 'epic', 'Mastermind', 'Chiss', [100, 40, 52, 54, 44, 80], '#2563eb', '#e2e8f0'],
  ['sw-ezra', 'Ezra Bridger', 'Spectre-6', 'Hero', 'rare', 'Skirmisher', 'Human', [72, 44, 72, 58, 80, 78], '#22c55e', '#2563eb'],
  ['sw-kanan', 'Kanan Jarrus', 'Caleb Dume', 'Hero', 'rare', 'Defender', 'Human', [78, 52, 68, 64, 82, 84], '#38bdf8', '#14532d'],
  ['sw-hera', 'Hera Syndulla', 'Ghost Captain', 'Hero', 'common', 'Leader', 'Twi\'lek', [86, 36, 66, 52, 34, 76], '#16a34a', '#f97316'],
  ['sw-sabine', 'Sabine Wren', 'Mandalorian Artist', 'Hero', 'rare', 'Blaster', 'Human', [82, 44, 72, 68, 58, 86], '#ec4899', '#6b21a8'],
  ['sw-bo-katan', 'Bo-Katan Kryze', 'Mandalore', 'Hero', 'rare', 'Leader', 'Human', [80, 50, 68, 74, 52, 88], '#0ea5e9', '#1e293b'],
  ['sw-moff-gideon', 'Moff Gideon', 'Imperial Remnant', 'Villain', 'rare', 'Mastermind', 'Human', [88, 52, 58, 70, 54, 82], '#dc2626', '#18181b'],
  ['sw-jango-fett', 'Jango Fett', 'Prime Clone', 'Villain', 'rare', 'Hunter', 'Human', [78, 48, 68, 68, 52, 92], '#2563eb', '#94a3b8'],
  ['sw-ventress', 'Asajj Ventress', 'Nightsister', 'Anti-Hero', 'epic', 'Assassin', 'Dathomirian', [76, 52, 84, 62, 84, 92], '#dc2626', '#475569'],
  ['sw-savage', 'Savage Opress', 'Nightbrother', 'Villain', 'rare', 'Bruiser', 'Zabrak', [46, 86, 64, 84, 72, 82], '#eab308', '#dc2626'],
  ['sw-cal-kestis', 'Cal Kestis', 'Jedi Survivor', 'Hero', 'epic', 'Duelist', 'Human', [78, 52, 76, 66, 84, 88], '#38bdf8', '#f97316'],
  ['sw-revans', 'Darth Revan', 'Prodigal Knight', 'Anti-Hero', 'rainbow', 'Boss', 'Human', [94, 66, 80, 78, 98, 96], '#7c3aed', '#dc2626'],
  ['sw-nihilus', 'Darth Nihilus', 'Lord of Hunger', 'Villain', 'secret', 'Mystic', 'Wound in Force', [74, 52, 66, 84, 98, 74], '#dc2626', '#09090b'],
  ['sw-bane', 'Darth Bane', 'Rule of Two', 'Villain', 'legendary', 'Bruiser', 'Human', [86, 84, 72, 92, 94, 92], '#991b1b', '#475569'],
  ['sw-starkiller', 'Starkiller', 'Galen Marek', 'Anti-Hero', 'ultra', 'Blaster', 'Human', [70, 62, 84, 74, 98, 90], '#38bdf8', '#dc2626'],
  ['sw-plo-koon', 'Plo Koon', 'Wolfpack Master', 'Hero', 'rare', 'Defender', 'Kel Dor', [84, 56, 68, 70, 84, 88], '#f97316', '#38bdf8'],
  ['sw-kit-fisto', 'Kit Fisto', 'Nautolan Master', 'Hero', 'rare', 'Duelist', 'Nautolan', [76, 56, 74, 68, 80, 88], '#22c55e', '#0e7490'],
  ['sw-shaak-ti', 'Shaak Ti', 'Kamino Overseer', 'Hero', 'rare', 'Mystic', 'Togruta', [84, 44, 72, 64, 84, 86], '#dc2626', '#f8fafc'],
  ['sw-padme', 'Padmé Amidala', 'Senator', 'Hero', 'common', 'Leader', 'Human', [88, 28, 50, 44, 28, 66], '#e2e8f0', '#b91c1c'],
  ['sw-tarkin', 'Grand Moff Tarkin', 'Death Star', 'Villain', 'common', 'Mastermind', 'Human', [94, 26, 36, 40, 26, 54], '#64748b', '#18181b'],
  ['sw-phasma', 'Captain Phasma', 'First Order', 'Villain', 'common', 'Tank', 'Human', [72, 58, 54, 76, 42, 80], '#cbd5e1', '#dc2626'],
  ['sw-krennic', 'Director Krennic', 'Advanced Weapons', 'Villain', 'common', 'Mastermind', 'Human', [86, 26, 38, 40, 26, 48], '#f8fafc', '#334155'],
];

export const STAR_WARS_HEROES: Hero[] = STAR_WARS_SPECS.map(
  ([id, name, alias, alignment, rarity, role, species, [intelligence, strength, speed, durability, power, combat], accent, accentSecondary]) => ({
    id,
    name,
    alias,
    universe: 'star-wars',
    alignment,
    rarity,
    stats: { intelligence, strength, speed, durability, power, combat },
    role,
    species,
    emoji: '',
    accent,
    accentSecondary,
    tagline: `${alias} · ${role}`,
  })
);
