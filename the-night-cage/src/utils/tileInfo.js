// Structured tooltip guide for every tile & monster in The Night Cage
export function getTileTooltip(tile, options = {}) {
  if (!tile) return null;
  const { inDanger = false } = options;

  const infoMap = {
    start: {
      title: 'Start Passage',
      tags: [{ text: 'Crumbling', kind: 'warn' }],
      desc: 'Your starting 2-exit corner. Collapses into a Pit the turn after you leave or if you Stay on it.'
    },
    straight: {
      title: 'Straight Passage',
      tags: [{ text: 'Crumbling', kind: 'warn' }],
      desc: 'Narrow straight corridor. Collapses into a Pit the turn after you move off or if you Stay on it.'
    },
    t: {
      title: tile.crumbling ? 'Crumbling T-Passage' : 'T-Passage',
      tags: tile.crumbling
        ? [{ text: 'Crumbling', kind: 'warn' }]
        : [{ text: 'Stable', kind: 'neutral' }],
      desc: tile.crumbling
        ? '3-way passage with cracked stone. Collapses into a Pit after you step off or Stay.'
        : 'Stable 3-way stone intersection. Never crumbles.'
    },
    fourway: {
      title: '4-Way Crossroads',
      tags: [{ text: 'Stable', kind: 'neutral' }],
      desc: 'Open 4-way intersection connecting all four directions. Never crumbles.'
    },
    key: {
      title: 'Key Chamber',
      tags: [
        tile.hasKey ? { text: 'Key Available', kind: 'gold' } : { text: 'Key Claimed', kind: 'neutral' },
        { text: 'Crumbling', kind: 'warn' }
      ],
      desc: tile.hasKey
        ? 'Move here to claim 1 Key (max 1 per Prisoner). Crumbling floor collapses into a Pit after leaving or Staying.'
        : 'Its Key has already been taken. Crumbling floor collapses into a Pit after leaving or Staying.'
    },
    gate: {
      title: 'Iron Gate',
      tags: [{ text: 'Escape Exit', kind: 'gold' }],
      desc: 'The only tile multiple Prisoners can occupy together. Gather all Prisoners here with their Keys to win!'
    },
    pit: {
      title: tile.dirgePitId ? 'The Dirge Chasm' : 'Bottomless Pit',
      tags: tile.dirgePitId
        ? [{ text: '9-Space Abyss', kind: 'danger' }]
        : [{ text: 'Blocks Sight', kind: 'info' }],
      desc: tile.dirgePitId
        ? 'Colossal 9-space Pit left by The Dirge. Persists while any part of it is lit. Blocks Monster sightlines.'
        : 'Blocks Monster sightlines. Leap in (or fall) to drift along its Row or Column edge and land next turn.'
    },
    wax_eater: {
      title: 'Wax Eater',
      tags: [{ text: 'Monster', kind: 'danger' }, { text: '4-Way Strike', kind: 'danger' }],
      desc: 'Triggers if anyone moves along, into, or out of its straight connected sightlines (wraps edges; blocked by walls/Pits). Hit: burn 3 tiles (2 if Blocked with Nerve) + Lights Out.'
    },
    keeper: {
      title: 'Keeper',
      tags: [
        { text: 'Advanced Monster', kind: 'danger' },
        { text: 'Persists in Dark', kind: 'warn' },
        ...(tile.hasKey ? [{ text: 'Holds Key', kind: 'gold' }] : [])
      ],
      desc: 'Stays on the board even when unlit. Strikes Front/Left/Right for 1 unblockable tile burn. Slip onto its green rear safely to claim its Key, or spend 1 Nerve to Charge.'
    },
    pit_fiend: {
      title: 'Pit Fiend',
      tags: [{ text: 'Advanced Monster', kind: 'danger' }, { text: 'Diagonal Shatter', kind: 'danger' }],
      desc: 'When placed, immediately turns every tile along all 4 non-wrapping diagonal lines into Pits (forcing Prisoners there to Fall), then becomes a Pit itself.'
    },
    pathless: {
      title: 'The Pathless',
      tags: [{ text: 'Boss Monster', kind: 'danger' }, { text: 'Unblockable · 5 Burn', kind: 'danger' }],
      desc: 'Triggered along connected corridors, but strikes EVERY space along its entire row & column through walls, gaps, and Pits for 5 unblockable discards + Lights Out.'
    },
    omen: {
      title: 'Omen',
      tags: [{ text: 'Boss Countdown', kind: 'warn' }],
      desc: '1st Omen redraws. 2nd Omen anchors THE DIRGE — a rotatable 9-space monolith that crushes everything beneath into a giant Pit.'
    }
  };

  const base = infoMap[tile.type];
  if (!base) return null;

  return {
    ...base,
    inDanger
  };
}
