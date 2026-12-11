import React from 'react';

const BASE_EXITS = {
  start: [0, 1],
  straight: [0, 2],
  t: [0, 1, 3],
  fourway: [0, 1, 2, 3],
  key: [0, 1, 2, 3],
  gate: [0, 1, 2, 3],
  wax_eater: [0, 1, 2, 3],
  keeper: [0, 1, 2, 3],
  pit_fiend: [0, 1, 2, 3],
  pathless: [0, 1, 2, 3],
  omen: [0, 1, 2, 3],
  pit: []
};

function getRotatedExits(type, rot = 0) {
  const base = BASE_EXITS[type] || [];
  return base.map((d) => ((d + rot) % 4 + 4) % 4);
}

// Bespoke woodcut/carved-stone SVG tile renderer
export function TileSVG({ tile, rotOverride = null }) {
  if (!tile) return null;
  const rot = rotOverride !== null ? rotOverride : (tile.rot || 0);
  const exits = getRotatedExits(tile.type, rot);
  const hasN = exits.includes(0);
  const hasE = exits.includes(1);
  const hasS = exits.includes(2);
  const hasW = exits.includes(3);

  // Pit tile (abyssal chasm)
  if (tile.type === 'pit') {
    const isDirge = Boolean(tile.dirgePitId);
    return (
      <svg viewBox="0 0 100 100" width="100%" height="100%" aria-label="Pit">
        <defs>
          <radialGradient id={`pitGrad_${tile.id}`} cx="50%" cy="50%" r="55%">
            <stop offset="0%" stopColor="#020203" />
            <stop offset="68%" stopColor={isDirge ? '#140809' : '#09090b'} />
            <stop offset="100%" stopColor="#1e1b18" />
          </radialGradient>
        </defs>
        <rect width="100" height="100" fill="#171412" />
        <polygon
          points="14,12 42,8 78,10 92,26 88,64 90,86 64,92 26,89 8,74 10,36"
          fill={`url(#pitGrad_${tile.id})`}
          stroke={isDirge ? '#6e2822' : '#4a433b'}
          strokeWidth="2.5"
        />
        <polygon
          points="24,23 50,18 76,25 80,56 72,78 44,81 22,72 20,42"
          fill="none"
          stroke={isDirge ? 'rgba(182, 54, 42, 0.35)' : 'rgba(130, 120, 106, 0.25)'}
          strokeWidth="1.4"
          strokeDasharray="4 4"
        />
        <circle cx="50" cy="50" r="16" fill="#020203" stroke="rgba(255,255,255,0.06)" strokeWidth="1" />
        <path d="M12,12 L24,24 M88,14 L76,26 M86,86 L72,76 M14,84 L24,72" stroke="#302b26" strokeWidth="1.5" />
      </svg>
    );
  }

  const corridorFill = tile.type === 'gate'
    ? '#2b251e'
    : tile.type === 'key'
      ? '#2a241c'
      : tile.type === 'wax_eater' || tile.type === 'pathless' || tile.type === 'keeper'
        ? '#1f1716'
        : '#27231e';

  const wallFill = '#12100e';
  const bevelStroke = tile.crumbling ? '#947a58' : '#574e44';

  return (
    <svg viewBox="0 0 100 100" width="100%" height="100%" aria-label={tile.type}>
      {/* Base solid dark rock walls */}
      <rect width="100" height="100" fill={wallFill} />

      {/* Subtle carved masonry lines in corners */}
      <path d="M0,18 H26 V0 M74,0 V26 H100 M100,82 H74 V100 M26,100 V74 H0" fill="none" stroke="rgba(255,255,255,0.035)" strokeWidth="1" />

      {/* Carved Corridor Floor */}
      <rect x="26" y="26" width="48" height="48" fill={corridorFill} />
      {hasN && <rect x="26" y="0" width="48" height="30" fill={corridorFill} />}
      {hasE && <rect x="70" y="26" width="30" height="48" fill={corridorFill} />}
      {hasS && <rect x="26" y="70" width="48" height="30" fill={corridorFill} />}
      {hasW && <rect x="0" y="26" width="30" height="48" fill={corridorFill} />}

      {/* Subtle stone floor cobble texture */}
      <path
        d="M34,36 H66 M36,52 H64 M34,64 H66 M48,28 V72"
        stroke="rgba(235, 220, 196, 0.05)"
        strokeWidth="1"
      />

      {/* Crisp Etched Corridor Wall Edges */}
      {!hasN && <line x1="26" y1="26" x2="74" y2="26" stroke={bevelStroke} strokeWidth="2.5" />}
      {!hasE && <line x1="74" y1="26" x2="74" y2="74" stroke={bevelStroke} strokeWidth="2.5" />}
      {!hasS && <line x1="26" y1="74" x2="74" y2="74" stroke={bevelStroke} strokeWidth="2.5" />}
      {!hasW && <line x1="26" y1="26" x2="26" y2="74" stroke={bevelStroke} strokeWidth="2.5" />}

      {hasN && (
        <>
          <line x1="26" y1="0" x2="26" y2="26" stroke={bevelStroke} strokeWidth="2.5" />
          <line x1="74" y1="0" x2="74" y2="26" stroke={bevelStroke} strokeWidth="2.5" />
        </>
      )}
      {hasE && (
        <>
          <line x1="74" y1="26" x2="100" y2="26" stroke={bevelStroke} strokeWidth="2.5" />
          <line x1="74" y1="74" x2="100" y2="74" stroke={bevelStroke} strokeWidth="2.5" />
        </>
      )}
      {hasS && (
        <>
          <line x1="26" y1="74" x2="26" y2="100" stroke={bevelStroke} strokeWidth="2.5" />
          <line x1="74" y1="74" x2="74" y2="100" stroke={bevelStroke} strokeWidth="2.5" />
        </>
      )}
      {hasW && (
        <>
          <line x1="0" y1="26" x2="26" y2="26" stroke={bevelStroke} strokeWidth="2.5" />
          <line x1="0" y1="74" x2="26" y2="74" stroke={bevelStroke} strokeWidth="2.5" />
        </>
      )}

      {/* CRUMBLING FRACTURE LINES (Official rule visual cue!) */}
      {tile.crumbling && (
        <g stroke="#d8b682" strokeWidth="1.25" strokeOpacity="0.65" fill="none">
          <path d="M29,31 L38,37 L35,44 M71,29 L63,36 L68,42" />
          <path d="M31,70 L40,62 L45,67 M69,71 L60,64 L64,58" />
          <rect x="6" y="6" width="88" height="88" stroke="#c89e64" strokeOpacity="0.32" strokeDasharray="6 5" strokeWidth="1.1" />
        </g>
      )}

      {/* START TILE INSIGNIA */}
      {tile.type === 'start' && (
        <g opacity="0.68">
          <circle cx="50" cy="50" r="13" fill="none" stroke="#d9b47a" strokeWidth="1.4" strokeDasharray="3 2" />
          <circle cx="50" cy="50" r="4" fill="#d9b47a" fillOpacity="0.4" />
        </g>
      )}

      {/* KEY TILE ARTWORK */}
      {tile.type === 'key' && tile.hasKey && (
        <g transform="translate(50,50)">
          <circle r="19" fill="rgba(232, 168, 72, 0.14)" />
          {/* Ornate Bone-Skull Key */}
          <circle cx="0" cy="-10" r="8.5" fill="#171310" stroke="#f5cb78" strokeWidth="2.4" />
          <circle cx="-2.8" cy="-11" r="1.4" fill="#f5cb78" />
          <circle cx="2.8" cy="-11" r="1.4" fill="#f5cb78" />
          <path d="M0,-1.5 V18 M0,10 H7 M0,15 H5.5" stroke="#f5cb78" strokeWidth="2.6" strokeLinecap="round" />
        </g>
      )}

      {/* GATE TILE ARTWORK */}
      {tile.type === 'gate' && (
        <g>
          <rect x="30" y="30" width="40" height="40" rx="18" fill="rgba(242, 198, 108, 0.08)" stroke="#e5b868" strokeWidth="2" />
          <line x1="40" y1="31" x2="40" y2="69" stroke="#e5b868" strokeWidth="2" />
          <line x1="50" y1="30" x2="50" y2="70" stroke="#e5b868" strokeWidth="2.2" />
          <line x1="60" y1="31" x2="60" y2="69" stroke="#e5b868" strokeWidth="2" />
          <line x1="31" y1="50" x2="69" y2="50" stroke="#e5b868" strokeWidth="2.2" />
          <circle cx="50" cy="50" r="5" fill="#14110e" stroke="#f7cf7c" strokeWidth="1.8" />
        </g>
      )}

      {/* WAX EATER MONSTER */}
      {tile.type === 'wax_eater' && (
        <g>
          <circle cx="50" cy="50" r="26" fill="rgba(148, 28, 22, 0.32)" />
          {/* Grasping tendrils along all 4 passages */}
          <path d="M50,26 L44,12 M50,26 L56,12 M50,74 L44,88 M50,74 L56,88 M26,50 L12,44 M26,50 L12,56 M74,50 L88,44 M74,50 L88,56" stroke="#c94438" strokeWidth="2" strokeLinecap="round" opacity="0.72" />
          {/* Dark ink body */}
          <path d="M32,46 C32,31 68,31 68,46 C72,62 62,72 50,70 C38,72 28,62 32,46 Z" fill="#090707" stroke="#d95244" strokeWidth="1.8" />
          {/* Unsettling eyes */}
          <circle cx="42" cy="44" r="3" fill="#f7e3c4" />
          <circle cx="58" cy="43" r="3.4" fill="#f7e3c4" />
          <circle cx="50" cy="39" r="2" fill="#e65345" />
          <circle cx="42.5" cy="44" r="1.2" fill="#090707" />
          <circle cx="58" cy="43" r="1.4" fill="#090707" />
          {/* Toothed Maw */}
          <path d="M39,55 Q50,65 61,55 Q50,59 39,55 Z" fill="#c94438" />
          <path d="M43,56 L45,60 L47,57 L50,61 L53,57 L55,60 L57,56" fill="none" stroke="#f7e3c4" strokeWidth="1.2" />
        </g>
      )}

      {/* KEEPER (ADVANCED MONSTER — Directional Maw + Safe Rear Key!) */}
      {tile.type === 'keeper' && (
        <g transform={`rotate(${((tile.facing ?? 0) * 90)}, 50, 50)`}>
          {/* Danger arc on Front (Top=N), Left, Right */}
          <path d="M22,34 A30,30 0 0,1 78,34" fill="none" stroke="#d94c3d" strokeWidth="2.4" strokeDasharray="4 3" />
          {/* Safe Rear Key Indicator at Bottom (South = opposite of facing!) */}
          <path d="M34,76 Q50,86 66,76" fill="none" stroke="#64a87d" strokeWidth="2.2" />
          {/* Hooded body */}
          <path d="M33,64 C30,36 42,22 50,22 C58,22 70,36 67,64 Z" fill="#0b0909" stroke="#d49e52" strokeWidth="1.7" />
          {/* Gaping Maw pointing UP (facing direction) */}
          <polygon points="50,11 43,23 57,23" fill="#d94c3d" />
          <circle cx="44" cy="37" r="2.6" fill="#f5cb78" />
          <circle cx="56" cy="37" r="2.6" fill="#f5cb78" />
          {/* Golden Key tucked safely at the rear */}
          {tile.hasKey && (
            <g transform="translate(50, 62)">
              <circle cx="0" cy="-2" r="4.5" fill="none" stroke="#f7cf7c" strokeWidth="2" />
              <path d="M0,2.5 V11 M0,7 H4" stroke="#f7cf7c" strokeWidth="2" strokeLinecap="round" />
            </g>
          )}
        </g>
      )}

      {/* PIT FIEND (ADVANCED MONSTER — Diagonal Fissures) */}
      {tile.type === 'pit_fiend' && (
        <g>
          <path d="M10,10 L90,90 M90,10 L10,90" stroke="#d94c3d" strokeWidth="2.5" strokeDasharray="5 4" opacity="0.82" />
          <circle cx="50" cy="50" r="22" fill="#050405" stroke="#d94c3d" strokeWidth="2" />
          <ellipse cx="42" cy="48" rx="4.5" ry="2.4" fill="#f7cf7c" />
          <ellipse cx="58" cy="48" rx="4.5" ry="2.4" fill="#f7cf7c" />
          <circle cx="42" cy="48" r="1.4" fill="#050405" />
          <circle cx="58" cy="48" r="1.4" fill="#050405" />
        </g>
      )}

      {/* THE PATHLESS (BOSS MONSTER — Full Row & Column Void Strike) */}
      {tile.type === 'pathless' && (
        <g>
          <line x1="50" y1="4" x2="50" y2="96" stroke="#e04838" strokeWidth="2.5" strokeDasharray="4 3" />
          <line x1="4" y1="50" x2="96" y2="50" stroke="#e04838" strokeWidth="2.5" strokeDasharray="4 3" />
          <polygon points="50,20 74,50 50,80 26,50" fill="#090607" stroke="#f05a4a" strokeWidth="2.2" />
          <circle cx="50" cy="46" r="7" fill="none" stroke="#f7e3c4" strokeWidth="1.8" />
          <circle cx="50" cy="46" r="2.2" fill="#e04838" />
          <path d="M40,60 H60" stroke="#f05a4a" strokeWidth="2" />
        </g>
      )}

      {/* OMEN TILE (BOSS COUNTDOWN FOR THE DIRGE) */}
      {tile.type === 'omen' && (
        <g>
          <circle cx="50" cy="50" r="22" fill="#0b0807" stroke="#e2a246" strokeWidth="2" />
          <circle cx="54" cy="47" r="15" fill="#18120e" />
          <circle cx="50" cy="50" r="27" fill="none" stroke="#d94c3d" strokeWidth="1.3" strokeDasharray="3 4" />
        </g>
      )}
    </svg>
  );
}

// Unique Candle-Shaped Prisoner Token (colorblind accessible via silhouette + color)
export function PrisonerCandleSVG({ prisoner, className = 'prisoner-token-svg' }) {
  const { color, lightsOut, candleShape, hasKey } = prisoner;

  return (
    <svg viewBox="0 0 48 64" className={className} aria-label={prisoner.name}>
      {/* Flame when LIT, curling smoke when LIGHTS OUT */}
      {!lightsOut ? (
        <g style={{ transformOrigin: '24px 20px', animation: 'flameDance 2.3s ease-in-out infinite' }}>
          <ellipse cx="24" cy="13" rx="9" ry="11" fill="rgba(247, 207, 124, 0.35)" />
          <path d="M24,4 C29,11 30,17 24,21 C18,17 19,11 24,4 Z" fill="#f7c86a" />
          <path d="M24,9 C26.5,13 27,17 24,19.5 C21,17 21.5,13 24,9 Z" fill="#fff7df" />
        </g>
      ) : (
        <path
          d="M24,21 Q20,15 25,11 Q29,7 24,3"
          fill="none"
          stroke="#9e968c"
          strokeWidth="2"
          strokeLinecap="round"
          opacity="0.7"
        />
      )}

      {/* Wick */}
      <line x1="24" y1="20" x2="24" y2="25" stroke="#181412" strokeWidth="2" />

      {/* Distinct candle silhouette per Prisoner */}
      {candleShape === 'taper' && (
        <path d="M18,25 L30,25 L33,57 L15,57 Z" fill={color} stroke="#0a0808" strokeWidth="2.4" />
      )}
      {candleShape === 'pillar' && (
        <rect x="13" y="25" width="22" height="32" rx="3" fill={color} stroke="#0a0808" strokeWidth="2.4" />
      )}
      {candleShape === 'stubby' && (
        <path d="M12,31 Q24,27 36,31 L37,57 L11,57 Z" fill={color} stroke="#0a0808" strokeWidth="2.4" />
      )}
      {candleShape === 'twisted' && (
        <path d="M16,25 C14,34 20,40 16,49 L15,57 L33,57 L32,49 C28,40 34,34 32,25 Z" fill={color} stroke="#0a0808" strokeWidth="2.4" />
      )}
      {candleShape === 'cathedral' && (
        <path d="M15,27 L24,23 L33,27 L34,57 L14,57 Z" fill={color} stroke="#0a0808" strokeWidth="2.4" />
      )}

      {/* Wax drip highlight */}
      <path d="M20,26 V35 Q20,38 22,35 V26" fill="rgba(255,255,255,0.3)" />

      {/* Tiny gleaming Key emblem at base if carrying a Key */}
      {hasKey && (
        <g transform="translate(36, 48)">
          <circle r="7.5" fill="#120f0d" stroke="#f7cf7c" strokeWidth="1.6" />
          <circle cx="0" cy="-2" r="2.2" fill="none" stroke="#f7cf7c" strokeWidth="1.4" />
          <path d="M0,0.5 V4.5 M0,3 H2.5" stroke="#f7cf7c" strokeWidth="1.4" strokeLinecap="round" />
        </g>
      )}
    </svg>
  );
}
