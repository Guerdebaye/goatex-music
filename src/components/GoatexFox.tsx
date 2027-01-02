import React, { useEffect, useId, useRef } from 'react';

export type FoxExpression =
  | 'idle'
  | 'welcome'
  | 'loading'
  | 'thinking'
  | 'coding'
  | 'reading'
  | 'writing'
  | 'flashcards'
  | 'magic'
  | 'listening'
  | 'leaping'
  | 'guiding'
  | 'focus'
  | 'success'
  | 'alert'
  | 'sleep';

export interface FoxExpressionMeta {
  id: FoxExpression;
  num: string;
  name: string;
  usage: string;
}

export const MUSIC_FOX_EXPRESSIONS: FoxExpressionMeta[] = [
  { id: 'idle', num: '01', name: 'Veille Studio', usage: 'Repos, barre latérale & pause' },
  { id: 'welcome', num: '02', name: 'Accueil Musical', usage: 'Ouverture & bienvenue' },
  { id: 'loading', num: '03', name: 'Sprint Import', usage: 'Importation, ondes & téléchargements' },
  { id: 'thinking', num: '04', name: 'Analyse Tempo', usage: 'Détection du rythme & temps forts' },
  { id: 'coding', num: '05', name: 'Console Sonore', usage: 'Égaliseur 10 bandes & réglages' },
  { id: 'reading', num: '06', name: 'Paroles Live', usage: 'Lecture des paroles synchronisées' },
  { id: 'writing', num: '07', name: 'Découpe & Export', usage: 'Enregistrement d’extraits audio & vidéo' },
  { id: 'flashcards', num: '08', name: 'Clips Fantômes', usage: 'Clips 0 Ko & cartes A–B' },
  { id: 'magic', num: '09', name: 'Alchimie Sonore', usage: 'Réverb, Lo-Fi & Spatial 8D' },
  { id: 'listening', num: '10', name: 'Écoute Live', usage: 'Lecture active & égaliseur' },
  { id: 'leaping', num: '11', name: 'Bond Musical', usage: 'Splash & glisser-déposer audio' },
  { id: 'guiding', num: '12', name: 'Découverte', usage: 'Recherche & exploration locale' },
  { id: 'focus', num: '13', name: 'Boucle A–B Focus', usage: 'Boucle précise & Focus/Nuit' },
  { id: 'success', num: '14', name: 'Clip Prêt', usage: 'Enregistrement et téléchargement terminés' },
  { id: 'alert', num: '15', name: 'Capture -15s', usage: 'Capture rétroactive instantanée' },
  { id: 'sleep', num: '16', name: 'Veille Nocturne', usage: 'Repos silencieux' },
];

interface PoseTransform {
  body?: string;
  head?: string;
  earL?: string;
  earR?: string;
  armL?: string;
  armR?: string;
  legL?: string;
  legR?: string;
  tail?: string;
}

const POSES: Record<FoxExpression, PoseTransform> = {
  idle: {},
  welcome: {
    head: 'rotate(3 180 162) translate(0,-4)',
    earL: 'rotate(-6 128 112)',
    earR: 'rotate(6 232 112)',
    armL: 'rotate(18 142 216)',
    armR: 'rotate(-112 218 216) translate(4,-4)',
  },
  loading: {
    body: 'rotate(6 180 250)',
    head: 'translate(5,-4) rotate(-2 180 162)',
    earL: 'rotate(-18 128 112)',
    earR: 'rotate(-14 232 112)',
    armL: 'rotate(46 142 216)',
    armR: 'rotate(-56 218 216)',
    legL: 'rotate(26 154 276)',
    legR: 'rotate(-28 206 276)',
  },
  thinking: {
    head: 'rotate(-4 180 162)',
    earR: 'rotate(7 230 110)',
    armL: 'rotate(-10 142 216)',
    armR: 'rotate(-92 218 216)',
  },
  coding: {
    head: 'translate(0,4) rotate(2 180 162)',
    earL: 'rotate(-5 128 112)',
    earR: 'rotate(5 232 112)',
    armL: 'rotate(-36 142 216)',
    armR: 'rotate(36 218 216)',
  },
  reading: {
    head: 'translate(0,5)',
    armL: 'rotate(-42 142 216)',
    armR: 'rotate(42 218 216)',
  },
  writing: {
    head: 'rotate(4 180 162) translate(0,3)',
    earL: 'rotate(-4 128 112)',
    armL: 'rotate(-46 142 216)',
    armR: 'rotate(-22 218 216)',
  },
  flashcards: {
    head: 'translate(0,-2)',
    armL: 'rotate(48 142 216)',
    armR: 'rotate(-48 218 216)',
  },
  magic: {
    head: 'translate(0,-3)',
    armL: 'rotate(66 142 216)',
    armR: 'rotate(-66 218 216)',
  },
  listening: {
    head: 'rotate(-2 180 162)',
    armL: 'rotate(24 142 216)',
    armR: 'rotate(-24 218 216)',
  },
  leaping: {
    body: 'translate(8,-18) rotate(16 180 210)',
    head: 'translate(4,-4) rotate(-8 180 162)',
    earL: 'rotate(-22 128 112)',
    earR: 'rotate(-16 232 112)',
    armL: 'rotate(-42 142 216)',
    armR: 'rotate(-78 218 216)',
    legL: 'rotate(42 154 276)',
    legR: 'rotate(26 206 276)',
    tail: 'rotate(20 204 268)',
  },
  guiding: {
    head: 'translate(3,-3) rotate(3 180 162)',
    earL: 'rotate(-5 128 112)',
    armL: 'rotate(16 142 216)',
    armR: 'rotate(-68 218 216)',
  },
  focus: {
    armL: 'rotate(-20 142 216)',
    armR: 'rotate(20 218 216)',
  },
  success: {
    head: 'translate(0,-6)',
    armL: 'rotate(106 142 216)',
    armR: 'rotate(-106 218 216)',
  },
  alert: {
    earL: 'rotate(7 128 112) translate(0,-6)',
    earR: 'rotate(-7 232 112) translate(0,-6)',
    armL: 'rotate(76 142 216)',
    armR: 'rotate(-76 218 216)',
  },
  sleep: {
    head: 'translate(0,4)',
    earL: 'rotate(-16 128 116)',
    earR: 'rotate(16 232 116)',
    armL: 'rotate(-14 142 216)',
    armR: 'rotate(14 218 216)',
  },
};

function EyeSvg({
  cx,
  cy,
  side,
  uid,
  lookX = 0,
  lookY = 0,
  wide = false,
  halfLid = false,
  scale = 1,
  techGlint = false,
}: {
  cx: number;
  cy: number;
  side: 'l' | 'r';
  uid: string;
  lookX?: number;
  lookY?: number;
  wide?: boolean;
  halfLid?: boolean;
  scale?: number;
  techGlint?: boolean;
}) {
  const tilt = side === 'l' ? 12 : -12;
  const lidY = wide ? -10.5 : halfLid ? -1.2 : -7.6;
  const botY = wide ? 11.2 : 9.0;
  const irisR = wide ? 8.8 : 8.3;

  return (
    <g className={`v35-eye-${side}`} transform={`translate(${cx},${cy}) scale(${scale})`}>
      <g transform={`rotate(${tilt})`}>
        <ellipse cx="0" cy="1.2" rx="14.5" ry={wide ? 12 : 9.6} fill="#762216" opacity="0.26" />
        <path
          d={`M-11 ${lidY - 3.6} Q0 ${lidY - 6.6} 11.5 ${lidY - 3.2}`}
          stroke="#87291B"
          strokeWidth="1.35"
          strokeLinecap="round"
          fill="none"
          opacity="0.46"
        />
        <path
          d={`M-13.2 0.8 C-8.8 ${lidY - 2.2}, 8.8 ${lidY - 2.2}, 13.6 0.2 C8.8 ${botY}, -8.8 ${botY}, -13.2 0.8 Z`}
          fill="#FFFDF9"
        />
        <circle cx={lookX} cy={lookY + 0.4} r={irisR} fill="#221712" />
        <circle cx={lookX} cy={lookY + 0.4} r={irisR - 0.9} fill={`url(#${uid}-irisAmber)`} />
        <circle
          cx={lookX}
          cy={lookY + 0.4}
          r={irisR - 1.6}
          fill="none"
          stroke="#FDE29B"
          strokeWidth="0.65"
          opacity="0.35"
        />
        <path
          d={`M${lookX - 5.1} ${lookY + 2.6} Q${lookX} ${lookY + 7.2} ${lookX + 5.1} ${lookY + 2.6} Q${lookX} ${lookY + 4.8} ${lookX - 5.1} ${lookY + 2.6} Z`}
          fill="#F8CD72"
          opacity="0.82"
        />
        <path
          d={`M${lookX - 6.8} ${lookY - 4.4} Q${lookX} ${lookY - 1.2} ${lookX + 6.8} ${lookY - 4.4} Q${lookX} ${lookY - 7.8} ${lookX - 6.8} ${lookY - 4.4} Z`}
          fill="#2A170C"
          opacity="0.34"
        />
        <ellipse
          cx={lookX}
          cy={lookY + 0.3}
          rx={wide ? 4.3 : 3.8}
          ry={wide ? 5.2 : 4.9}
          fill="#130E0B"
        />
        <circle cx={lookX + 2.7} cy={lookY - 2.5} r="2.3" fill="#FFFFFF" />
        <circle
          cx={lookX - 2.3}
          cy={lookY + 2.6}
          r="1.05"
          fill={techGlint ? '#7DD3FC' : '#FFFFFF'}
          opacity={techGlint ? 0.92 : 0.78}
        />
        {halfLid ? (
          <>
            <path d="M-14 -1.2 Q0 -3.4 14 -1.2 L14 -11 L-14 -11 Z" fill="#C44A35" />
            <path
              d="M-13.5 -0.8 Q0 -2.8 13.5 -0.8"
              stroke="#1A1411"
              strokeWidth="2.9"
              strokeLinecap="round"
              fill="none"
            />
          </>
        ) : (
          <path
            d={`M-14.2 1.4 C-9.5 ${lidY - 2.8}, 8.5 ${lidY - 2.8}, 14.4 -0.4`}
            stroke="#18120F"
            strokeWidth="3.2"
            strokeLinecap="round"
            fill="none"
          />
        )}
        <path
          d="M-10.2 4.4 Q0 8.8 10.2 4.2"
          stroke="#1A1411"
          strokeWidth="1.3"
          strokeLinecap="round"
          fill="none"
          opacity="0.5"
        />
      </g>
    </g>
  );
}

function renderEyes(expr: FoxExpression, uid: string): React.ReactNode {
  const activeTech = ['coding', 'thinking', 'reading', 'magic', 'loading'].includes(expr);
  switch (expr) {
    case 'thinking':
      return (
        <>
          <EyeSvg cx={147} cy={154} side="l" uid={uid} lookX={2.2} lookY={-0.6} techGlint={activeTech} />
          <EyeSvg cx={213} cy={154} side="r" uid={uid} lookX={2.2} lookY={-0.6} techGlint={activeTech} />
          <rect
            x="125"
            y="138"
            width="42"
            height="31"
            rx="10"
            fill="#EBF6FC"
            fillOpacity="0.22"
            stroke="#1E4E79"
            strokeWidth="4.1"
          />
          <rect
            x="193"
            y="138"
            width="42"
            height="31"
            rx="10"
            fill="#EBF6FC"
            fillOpacity="0.22"
            stroke="#1E4E79"
            strokeWidth="4.1"
          />
          <path d="M167 152 Q180 148 193 152" stroke="#1E4E79" strokeWidth="4" fill="none" strokeLinecap="round" />
        </>
      );
    case 'coding':
      return (
        <>
          <EyeSvg cx={147} cy={155} side="l" uid={uid} lookX={0.4} lookY={2.2} techGlint />
          <EyeSvg cx={213} cy={155} side="r" uid={uid} lookX={-0.4} lookY={2.2} techGlint />
          <path d="M134 139 Q147 141.5 159 144.5" stroke="#241914" strokeWidth="3" strokeLinecap="round" fill="none" opacity="0.72" />
          <path d="M226 139 Q213 141.5 201 144.5" stroke="#241914" strokeWidth="3" strokeLinecap="round" fill="none" opacity="0.72" />
        </>
      );
    case 'loading':
      return (
        <>
          <EyeSvg cx={148} cy={155} side="l" uid={uid} lookX={2.6} techGlint={activeTech} />
          <EyeSvg cx={214} cy={155} side="r" uid={uid} lookX={2.6} techGlint={activeTech} />
          <path d="M134 139 Q148 142 160 146" stroke="#241914" strokeWidth="3.6" strokeLinecap="round" fill="none" />
          <path d="M226 139 Q212 142 200 146" stroke="#241914" strokeWidth="3.6" strokeLinecap="round" fill="none" />
        </>
      );
    case 'success':
      return (
        <>
          <path d="M133 157 Q147 141 161 157" stroke="#18120F" strokeWidth="5.2" strokeLinecap="round" fill="none" />
          <path d="M199 157 Q213 141 227 157" stroke="#18120F" strokeWidth="5.2" strokeLinecap="round" fill="none" />
          <ellipse cx="131" cy="171" rx="8.5" ry="3.8" fill="#EB8B76" opacity="0.52" />
          <ellipse cx="229" cy="171" rx="8.5" ry="3.8" fill="#EB8B76" opacity="0.52" />
        </>
      );
    case 'alert':
      return (
        <>
          <EyeSvg cx={147} cy={154} side="l" uid={uid} wide />
          <EyeSvg cx={213} cy={154} side="r" uid={uid} wide />
        </>
      );
    case 'focus':
      return (
        <>
          <EyeSvg cx={147} cy={155} side="l" uid={uid} halfLid />
          <EyeSvg cx={213} cy={155} side="r" uid={uid} halfLid />
        </>
      );
    case 'sleep':
      return (
        <>
          <path d="M135 155 Q147 165 159 155" stroke="#18120F" strokeWidth="4.8" strokeLinecap="round" fill="none" />
          <path d="M201 155 Q213 165 225 155" stroke="#18120F" strokeWidth="4.8" strokeLinecap="round" fill="none" />
        </>
      );
    case 'welcome':
      return (
        <>
          <EyeSvg cx={147} cy={153} side="l" uid={uid} scale={1.04} />
          <EyeSvg cx={213} cy={153} side="r" uid={uid} scale={1.04} />
        </>
      );
    case 'reading':
      return (
        <>
          <EyeSvg cx={147} cy={158} side="l" uid={uid} lookY={2.6} techGlint={activeTech} />
          <EyeSvg cx={213} cy={158} side="r" uid={uid} lookY={2.6} techGlint={activeTech} />
        </>
      );
    case 'listening':
      return (
        <>
          <path d="M135 156 Q147 145 159 156" stroke="#18120F" strokeWidth="4.8" strokeLinecap="round" fill="none" />
          <path d="M201 156 Q213 145 225 156" stroke="#18120F" strokeWidth="4.8" strokeLinecap="round" fill="none" />
        </>
      );
    case 'guiding':
      return (
        <>
          <EyeSvg cx={148} cy={154} side="l" uid={uid} lookX={2.2} />
          <EyeSvg cx={214} cy={154} side="r" uid={uid} lookX={2.2} />
        </>
      );
    case 'writing':
      return (
        <>
          <EyeSvg cx={147} cy={156} side="l" uid={uid} lookX={2.2} lookY={2.6} />
          <EyeSvg cx={213} cy={156} side="r" uid={uid} lookX={2.2} lookY={2.6} />
        </>
      );
    case 'magic':
      return (
        <>
          <EyeSvg cx={147} cy={153} side="l" uid={uid} lookY={-2.2} techGlint={activeTech} />
          <EyeSvg cx={213} cy={153} side="r" uid={uid} lookY={-2.2} techGlint={activeTech} />
        </>
      );
    case 'leaping':
      return (
        <>
          <EyeSvg cx={149} cy={154} side="l" uid={uid} lookX={3} />
          <EyeSvg cx={215} cy={154} side="r" uid={uid} lookX={3} />
        </>
      );
    default:
      return (
        <>
          <EyeSvg cx={147} cy={154} side="l" uid={uid} />
          <EyeSvg cx={213} cy={154} side="r" uid={uid} />
        </>
      );
  }
}

function renderMouth(expr: FoxExpression): React.ReactNode {
  if (expr === 'success' || expr === 'welcome') {
    return (
      <path d="M172 204 Q180 212 188 204" stroke="#281E19" strokeWidth="2.2" strokeLinecap="round" fill="none" />
    );
  }
  if (expr === 'alert') {
    return <ellipse cx="180" cy="208" rx="3.4" ry="2.6" fill="#281E19" opacity="0.82" />;
  }
  return (
    <path
      d="M174 205.5 Q180 209.8 186 205.5"
      stroke="#281E19"
      strokeWidth="2"
      strokeLinecap="round"
      fill="none"
      opacity="0.82"
    />
  );
}

/**
 * Music-adapted hand props (Discret mode: clean without cluttered HUD layers)
 */
function renderHandProp(expr: FoxExpression): React.ReactNode {
  if (expr === 'coding') {
    return (
      <g className="v35-code-panel">
        <rect
          x="122"
          y="242"
          width="116"
          height="58"
          rx="10"
          fill="#131B26"
          fillOpacity="0.95"
          stroke="#38BDF8"
          strokeWidth="2.2"
        />
        <rect x="122" y="242" width="116" height="13" rx="6" fill="#1C293B" />
        <circle cx="132" cy="248.5" r="2.2" fill="#B44332" />
        <circle cx="139.5" cy="248.5" r="2.2" fill="#E0A12C" />
        <circle cx="147" cy="248.5" r="2.2" fill="#2A6B4F" />
        <text x="204" y="251.5" fontFamily="JetBrains Mono, monospace" fontSize="8" fontWeight="700" fill="#38BDF8">
          MIX
        </text>
        <line x1="133" y1="265" x2="188" y2="265" stroke="#38BDF8" strokeWidth="2.6" strokeLinecap="round" className="v35-code-line-1" />
        <line x1="141" y1="276" x2="212" y2="276" stroke="#F8CD72" strokeWidth="2.6" strokeLinecap="round" className="v35-code-line-2" />
        <line x1="133" y1="287" x2="174" y2="287" stroke="#5EEAD4" strokeWidth="2.6" strokeLinecap="round" className="v35-code-line-3" />
        <rect x="180" y="283.5" width="5.5" height="7" rx="1" fill="#38BDF8" className="v35-code-cursor" />
      </g>
    );
  }
  if (expr === 'reading') {
    return (
      <g className="v35-book">
        <path
          d="M128 248 Q154 240 180 250 L180 285 Q154 275 128 283 Z"
          fill="#FFFDF9"
          stroke="#1E4E79"
          strokeWidth="3"
          strokeLinejoin="round"
        />
        <path
          d="M232 248 Q206 240 180 250 L180 285 Q206 275 232 283 Z"
          fill="#F0E9DC"
          stroke="#1E4E79"
          strokeWidth="3"
          strokeLinejoin="round"
        />
        <line x1="180" y1="250" x2="180" y2="285" stroke="#112E4B" strokeWidth="3.2" strokeLinecap="round" />
        <line x1="139" y1="259" x2="168" y2="262" stroke="#1E4E79" strokeWidth="2.4" strokeLinecap="round" opacity="0.62" />
        <line x1="139" y1="268" x2="166" y2="271" stroke="#B44332" strokeWidth="2.4" strokeLinecap="round" opacity="0.78" />
        <line x1="192" y1="262" x2="221" y2="259" stroke="#1E4E79" strokeWidth="2.4" strokeLinecap="round" opacity="0.62" />
        <line x1="194" y1="271" x2="218" y2="269" stroke="#5D534A" strokeWidth="2.4" strokeLinecap="round" opacity="0.52" />
      </g>
    );
  }
  if (expr === 'writing') {
    return (
      <g className="v35-writing-pad">
        <g transform="rotate(-4 214 268)">
          <rect x="166" y="236" width="88" height="62" rx="9" fill="#FFFDF9" stroke="#1E4E79" strokeWidth="2.8" />
          <rect x="166" y="236" width="88" height="12" rx="6" fill="#EBF2F8" />
          <line x1="178" y1="258" x2="236" y2="258" stroke="#1E4E79" strokeWidth="2.8" strokeLinecap="round" className="v35-ink-1" />
          <line x1="178" y1="270" x2="228" y2="270" stroke="#B44332" strokeWidth="2.8" strokeLinecap="round" className="v35-ink-2" />
          <line x1="178" y1="282" x2="218" y2="282" stroke="#0EA5E9" strokeWidth="2.6" strokeLinecap="round" className="v35-ink-3" />
          <text x="232" y="288" fontFamily="Georgia, serif" fontSize="16" fontWeight="700" fill="#E0A12C">
            ♪
          </text>
        </g>
        <g className="v35-pen">
          <path d="M225 268 L263 230 L271 238 L233 276 L221 279 Z" fill="#1E4E79" />
          <path d="M256 237 L264 245" stroke="#38BDF8" strokeWidth="2.8" />
          <path d="M221 279 L227 269 L231 273 Z" fill="#E0A12C" />
        </g>
      </g>
    );
  }
  if (expr === 'flashcards') {
    return (
      <g className="v35-cards">
        <g className="v35-card-back">
          <rect x="44" y="182" width="56" height="40" rx="8" fill="#E9F4EE" stroke="#2A6B4F" strokeWidth="2.6" />
          <text x="64" y="209" fontFamily="Georgia, serif" fontSize="20" fontWeight="700" fill="#2A6B4F">
            ♫
          </text>
        </g>
        <g className="v35-card-front">
          <rect x="260" y="182" width="56" height="40" rx="8" fill="#FFFDF9" stroke="#1E4E79" strokeWidth="2.6" />
          <text x="272" y="207" fontFamily="JetBrains Mono, monospace" fontSize="15" fontWeight="700" fill="#1E4E79">
            A–B
          </text>
        </g>
      </g>
    );
  }
  return null;
}

function renderHeadgear(expr: FoxExpression): React.ReactNode {
  if (expr !== 'listening') return null;
  return (
    <g className="v35-headphones">
      <path d="M100 134 C106 70, 254 70, 260 134" stroke="#1E4E79" strokeWidth="8" strokeLinecap="round" fill="none" />
      <path
        d="M106 128 C112 76, 248 76, 254 128"
        stroke="#38BDF8"
        strokeWidth="2.1"
        strokeLinecap="round"
        fill="none"
        opacity="0.65"
      />
      <rect x="84" y="128" width="21" height="39" rx="9.5" fill="#1E4E79" />
      <rect x="89" y="135" width="6.5" height="25" rx="3.2" fill="#E0A12C" />
      <circle cx="94" cy="161" r="2" fill="#38BDF8" className="v35-clasp-core" />
      <rect x="255" y="128" width="21" height="39" rx="9.5" fill="#112E4B" />
      <rect x="264.5" y="135" width="6.5" height="25" rx="3.2" fill="#E0A12C" />
      <circle cx="266" cy="161" r="2" fill="#38BDF8" className="v35-clasp-core" />
    </g>
  );
}

function renderProp(expr: FoxExpression): React.ReactNode {
  switch (expr) {
    case 'thinking':
      return (
        <g className="v35-spark">
          <path d="M284 52 L290 70 L308 76 L290 82 L284 100 L278 82 L260 76 L278 70 Z" fill="#1E4E79" />
          <path d="M284 62 L287 73 L298 76 L287 79 L284 90 L281 79 L270 76 L281 73 Z" fill="#38BDF8" opacity="0.85" />
          <circle cx="310" cy="54" r="4.2" fill="#E0A12C" />
        </g>
      );
    case 'loading':
      return (
        <g className="v35-speed-lines">
          <line className="v35-speed-1" x1="20" y1="166" x2="66" y2="166" stroke="#0EA5E9" strokeWidth="4.2" strokeLinecap="round" />
          <line className="v35-speed-2" x1="8" y1="186" x2="58" y2="186" stroke="#C34934" strokeWidth="3.8" strokeLinecap="round" />
          <line className="v35-speed-3" x1="28" y1="206" x2="68" y2="206" stroke="#E0A12C" strokeWidth="3.2" strokeLinecap="round" />
        </g>
      );
    case 'success':
      return (
        <g className="v35-confetti">
          <path d="M180 16 L187 36 L207 43 L187 50 L180 70 L173 50 L153 43 L173 36 Z" fill="#E0A12C" />
          <circle cx="132" cy="48" r="4.8" fill="#2A6B4F" />
          <circle cx="228" cy="48" r="4.8" fill="#0EA5E9" />
          <rect x="112" y="76" width="8" height="8" rx="2" transform="rotate(24 116 80)" fill="#B44332" />
          <rect x="242" y="74" width="8" height="8" rx="2" transform="rotate(-22 246 78)" fill="#E0A12C" />
        </g>
      );
    case 'alert':
      return (
        <g>
          <circle className="v35-alert-ring" cx="180" cy="44" r="22" fill="none" stroke="#B44332" strokeWidth="2.4" />
          <g className="v35-spark">
            <rect x="174.5" y="18" width="11" height="33" rx="5.5" fill="#B44332" />
            <circle cx="180" cy="64" r="6.2" fill="#B44332" />
          </g>
        </g>
      );
    case 'focus':
      return (
        <g>
          <circle className="v35-zen-outer" cx="180" cy="44" r="24" fill="none" stroke="#0EA5E9" strokeWidth="2" strokeDasharray="5 5" opacity="0.55" />
          <g className="v35-zen">
            <circle cx="180" cy="44" r="15" fill="none" stroke="#2A6B4F" strokeWidth="3.6" opacity="0.6" />
            <circle cx="180" cy="44" r="6.8" fill="#2A6B4F" />
          </g>
        </g>
      );
    case 'sleep':
      return (
        <g className="v35-zzz" fontFamily="JetBrains Mono, monospace" fontWeight="700" fill="#1E4E79">
          <text x="256" y="92" fontSize="19" opacity="0.9">z</text>
          <text x="276" y="68" fontSize="24" fill="#0EA5E9" opacity="0.78">Z</text>
          <text x="300" y="45" fontSize="15" opacity="0.5">z</text>
        </g>
      );
    case 'welcome':
      return (
        <g className="v35-spark">
          <path d="M300 84 L305 97 L318 102 L305 107 L300 120 L295 107 L282 102 L295 97 Z" fill="#E0A12C" />
          <path d="M62 96 L66 105 L75 109 L66 113 L62 122 L58 113 L49 109 L58 105 Z" fill="#0EA5E9" opacity="0.9" />
        </g>
      );
    case 'reading':
      return (
        <g className="v35-spark">
          <path d="M180 218 L184 227 L193 231 L184 235 L180 244 L176 235 L167 231 L176 227 Z" fill="#0EA5E9" />
        </g>
      );
    case 'listening':
      return (
        <g>
          <rect className="v35-eq-bar v35-eq-3" x="156" y="48" width="5" height="16" rx="2.5" fill="#E0A12C" />
          <rect className="v35-eq-bar v35-eq-2" x="166" y="38" width="5" height="26" rx="2.5" fill="#0EA5E9" />
          <rect className="v35-eq-bar v35-eq-1" x="177.5" y="34" width="5" height="30" rx="2.5" fill="#1E4E79" />
          <rect className="v35-eq-bar v35-eq-2" x="189" y="38" width="5" height="26" rx="2.5" fill="#0EA5E9" />
          <rect className="v35-eq-bar v35-eq-3" x="199" y="48" width="5" height="16" rx="2.5" fill="#E0A12C" />
          <g className="v35-waves">
            <path d="M64 136 Q52 148 64 160" stroke="#1E4E79" strokeWidth="3.8" strokeLinecap="round" fill="none" />
            <path d="M51 128 Q36 148 51 168" stroke="#0EA5E9" strokeWidth="3.2" strokeLinecap="round" fill="none" opacity="0.85" />
            <path d="M294 132 Q305 144 294 156" stroke="#1E4E79" strokeWidth="3.8" strokeLinecap="round" fill="none" />
          </g>
        </g>
      );
    case 'guiding':
      return (
        <g className="v35-guide-beacon">
          <circle cx="294" cy="184" r="20" fill="none" stroke="#0EA5E9" strokeWidth="1.6" strokeDasharray="5 4" opacity="0.8" />
          <circle cx="294" cy="184" r="14" fill="#FBF3E4" stroke="#E0A12C" strokeWidth="2.6" />
          <path d="M294 174 L297 181 L304 184 L297 187 L294 194 L291 187 L284 184 L291 181 Z" fill="#1E4E79" />
        </g>
      );
    case 'writing':
      return (
        <g className="v35-spark">
          <path d="M286 196 L290 205 L299 209 L290 213 L286 222 L282 213 L273 209 L282 205 Z" fill="#E0A12C" />
        </g>
      );
    case 'flashcards':
      return (
        <g className="v35-zen">
          <path d="M161 38 A22 22 0 1 1 199 38" stroke="#2A6B4F" strokeWidth="3.6" strokeLinecap="round" fill="none" />
          <polygon points="199,30 206,42 192,41" fill="#2A6B4F" />
          <circle cx="180" cy="48" r="3.4" fill="#0EA5E9" />
        </g>
      );
    case 'magic':
      return (
        <g className="v35-constellation">
          <path className="v35-synapse" d="M62 66 Q120 18 180 20 Q240 18 298 66" stroke="#0EA5E9" strokeWidth="2.3" fill="none" opacity="0.85" />
          <line className="v35-synapse" x1="62" y1="66" x2="40" y2="118" stroke="#E0A12C" strokeWidth="2" opacity="0.8" />
          <line className="v35-synapse" x1="298" y1="66" x2="320" y2="118" stroke="#E0A12C" strokeWidth="2" opacity="0.8" />
          <line x1="62" y1="66" x2="180" y2="20" stroke="#1E4E79" strokeWidth="1.6" opacity="0.45" />
          <line x1="298" y1="66" x2="180" y2="20" stroke="#1E4E79" strokeWidth="1.6" opacity="0.45" />
          <circle cx="180" cy="20" r="10" fill="#E0A12C" />
          <circle cx="180" cy="20" r="4.2" fill="#FFFDF9" />
          <circle cx="62" cy="66" r="7.5" fill="#1E4E79" />
          <circle cx="62" cy="66" r="2.8" fill="#38BDF8" />
          <circle cx="298" cy="66" r="7.5" fill="#B44332" />
          <circle cx="298" cy="66" r="2.8" fill="#FFFDF9" />
          <circle cx="40" cy="118" r="5.2" fill="#2A6B4F" />
          <circle cx="320" cy="118" r="5.2" fill="#0EA5E9" />
        </g>
      );
    case 'leaping':
      return (
        <g className="v35-leap-arcs">
          <path d="M22 318 Q112 346 232 326" stroke="#E0A12C" strokeWidth="3.8" strokeLinecap="round" fill="none" opacity="0.82" />
          <path d="M14 294 Q68 312 118 302" stroke="#0EA5E9" strokeWidth="3.2" strokeLinecap="round" fill="none" opacity="0.72" />
          <path d="M304 94 L308 103 L317 107 L308 111 L304 120 L300 111 L291 107 L300 103 Z" fill="#E0A12C" />
        </g>
      );
    default:
      return null;
  }
}

export interface GoatexFoxProps {
  expr?: FoxExpression;
  headOnly?: boolean;
  trackCursor?: boolean;
  className?: string;
}

/**
 * GOATEX MUSIC — Official Refined Fox V3.5 Mascot (Discret mode).
 * Preserves the exact silhouette, terracotta fur, amber gaze, cobalt scarf,
 * subtle < > clasp + optical core, and 16 organic motion states.
 */
export const GoatexFox: React.FC<GoatexFoxProps> = ({
  expr = 'idle',
  headOnly = false,
  trackCursor = false,
  className = '',
}) => {
  const rawId = useId();
  const uid = `gx${rawId.replace(/[^a-zA-Z0-9]/g, '')}`;
  const eyeLayerRef = useRef<SVGGElement | null>(null);
  const svgRef = useRef<SVGSVGElement | null>(null);

  useEffect(() => {
    if (!trackCursor) return;
    const trackable = ['idle', 'welcome', 'guiding', 'flashcards', 'focus', 'coding'];
    if (!trackable.includes(expr)) {
      eyeLayerRef.current?.removeAttribute('transform');
      return;
    }
    let targetX = 0;
    let targetY = 0;
    let curX = 0;
    let curY = 0;
    let raf = 0;

    const onMove = (e: PointerEvent) => {
      const el = svgRef.current;
      if (!el) return;
      const r = el.getBoundingClientRect();
      const cx = r.left + r.width / 2;
      const cy = r.top + r.height / 2;
      targetX = Math.max(-1, Math.min(1, (e.clientX - cx) / 260)) * 4.5;
      targetY = Math.max(-1, Math.min(1, (e.clientY - cy) / 260)) * 3.0;
    };

    const tick = () => {
      curX += (targetX - curX) * 0.14;
      curY += (targetY - curY) * 0.14;
      if (eyeLayerRef.current) {
        eyeLayerRef.current.setAttribute('transform', `translate(${curX.toFixed(2)}, ${curY.toFixed(2)})`);
      }
      raf = requestAnimationFrame(tick);
    };

    window.addEventListener('pointermove', onMove, { passive: true });
    raf = requestAnimationFrame(tick);
    return () => {
      window.removeEventListener('pointermove', onMove);
      cancelAnimationFrame(raf);
    };
  }, [trackCursor, expr]);

  const pose = POSES[expr] || {};
  const viewBox = headOnly ? '74 34 212 214' : '0 0 360 360';

  const defs = (
    <defs>
      <linearGradient id={`${uid}-coat`} x1="15%" y1="6%" x2="88%" y2="94%">
        <stop offset="0%" stopColor="#ED7857" />
        <stop offset="46%" stopColor="#C64B34" />
        <stop offset="100%" stopColor="#812416" />
      </linearGradient>
      <linearGradient id={`${uid}-coatLight`} x1="0%" y1="0%" x2="100%" y2="100%">
        <stop offset="0%" stopColor="#F58665" />
        <stop offset="62%" stopColor="#C94E38" />
        <stop offset="100%" stopColor="#962F1F" />
      </linearGradient>
      <linearGradient id={`${uid}-stocking`} x1="20%" y1="0%" x2="80%" y2="100%">
        <stop offset="0%" stopColor="#C84D37" />
        <stop offset="32%" stopColor="#6B2B21" />
        <stop offset="62%" stopColor="#241C18" />
        <stop offset="100%" stopColor="#130F0C" />
      </linearGradient>
      <linearGradient id={`${uid}-tail`} x1="10%" y1="92%" x2="86%" y2="8%">
        <stop offset="0%" stopColor="#782014" />
        <stop offset="50%" stopColor="#C94E37" />
        <stop offset="100%" stopColor="#EE7A5A" />
      </linearGradient>
      <linearGradient id={`${uid}-ivory`} x1="10%" y1="0%" x2="90%" y2="100%">
        <stop offset="0%" stopColor="#FFFDF9" />
        <stop offset="58%" stopColor="#F6F0E5" />
        <stop offset="100%" stopColor="#E0D4C1" />
      </linearGradient>
      <linearGradient id={`${uid}-scarf`} x1="0%" y1="0%" x2="100%" y2="100%">
        <stop offset="0%" stopColor="#2E6FA9" />
        <stop offset="52%" stopColor="#1D4C77" />
        <stop offset="100%" stopColor="#0E2842" />
      </linearGradient>
      <linearGradient id={`${uid}-gold`} x1="0%" y1="0%" x2="100%" y2="100%">
        <stop offset="0%" stopColor="#FFE8A6" />
        <stop offset="50%" stopColor="#E0A12C" />
        <stop offset="100%" stopColor="#9E650C" />
      </linearGradient>
      <radialGradient id={`${uid}-irisAmber`} cx="42%" cy="38%" r="64%">
        <stop offset="0%" stopColor="#FAD074" />
        <stop offset="48%" stopColor="#CC7A22" />
        <stop offset="100%" stopColor="#582909" />
      </radialGradient>
    </defs>
  );

  const headSvg = (
    <g transform={pose.head}>
      <g className="v35-head">
        {/* Left Ear */}
        <g transform={pose.earL}>
          <g className="v35-ear-l">
            <path
              d="M110 138 C98 107, 94 71, 105 43 C127 56, 149 79, 163 104 C145 118, 126 130, 110 138 Z"
              fill={`url(#${uid}-coatLight)`}
            />
            <path
              d="M107 49 C125 60, 144 80, 157 101"
              stroke="#FFC4A0"
              strokeWidth="1.6"
              strokeLinecap="round"
              opacity="0.45"
              fill="none"
            />
            <path
              d="M105 43 C115 49, 126 58, 135 69 C121 69, 109 73, 101 81 C98 67, 100 54, 105 43 Z"
              fill="#1D1613"
            />
            <path
              d="M114 126 C108 106, 107 83, 112 68 C126 76, 139 92, 147 108 C135 116, 123 122, 114 126 Z"
              fill="#1A1411"
            />
            <path
              d="M114 125 C119 111, 125 103, 132 99 L129 108 L140 101 L135 111 L145 108 C135 117, 124 122, 114 125 Z"
              fill="#FAF5EC"
              opacity="0.96"
            />
          </g>
        </g>

        {/* Right Ear */}
        <g transform={pose.earR}>
          <g className="v35-ear-r">
            <path
              d="M250 138 C262 107, 266 71, 255 43 C233 56, 211 79, 197 104 C215 118, 234 130, 250 138 Z"
              fill={`url(#${uid}-coat)`}
            />
            <path
              d="M253 49 C235 60, 216 80, 203 101"
              stroke="#F6A27E"
              strokeWidth="1.4"
              strokeLinecap="round"
              opacity="0.34"
              fill="none"
            />
            <path
              d="M255 43 C245 49, 234 58, 225 69 C239 69, 251 73, 259 81 C262 67, 260 54, 255 43 Z"
              fill="#191310"
            />
            <path
              d="M246 126 C252 106, 253 83, 248 68 C234 76, 221 92, 213 108 C225 116, 237 122, 246 126 Z"
              fill="#1A1411"
            />
            <path
              d="M246 125 C241 111, 235 103, 228 99 L231 108 L220 101 L225 111 L215 108 C225 117, 236 122, 246 125 Z"
              fill="#F0E9DD"
              opacity="0.94"
            />
          </g>
        </g>

        {/* Sculpted Official Vulpine Cranium */}
        <path
          d="M180 94 C212 94, 242 108, 259 134 C266 139, 272 143, 269 148 C265 151, 259 152, 265 157 C253 178, 221 204, 180 215 C139 204, 107 178, 95 157 C101 152, 95 151, 91 148 C88 143, 94 139, 101 134 C118 108, 148 94, 180 94 Z"
          fill={`url(#${uid}-coat)`}
        />
        <path
          d="M180 94 C212 94, 242 108, 259 134 C266 139, 272 143, 269 148 C265 151, 259 152, 265 157 C253 178, 221 204, 180 215 Z"
          fill="#792216"
          opacity="0.22"
        />
        <path
          d="M180 98 C170 118, 168 142, 174 177 L180 185 L186 177 C192 142, 190 118, 180 98 Z"
          fill="#F3896B"
          opacity="0.42"
        />
        <path
          d="M180 101 C176 120, 175 144, 178 174 L180 179 L182 174 C185 144, 184 120, 180 101 Z"
          fill="#FFD1B3"
          opacity="0.24"
        />
        <ellipse cx="147" cy="135" rx="10" ry="3" transform="rotate(-10 147 135)" fill="#F9E2CD" opacity="0.34" />
        <ellipse cx="213" cy="135" rx="10" ry="3" transform="rotate(10 213 135)" fill="#F9E2CD" opacity="0.30" />

        {/* Feathered Ivory Cheeks & Tapered Muzzle */}
        <path
          d="M97 145 C114 148, 136 158, 155 174 C164 182, 171 190, 180 192 L180 215 C141 205, 110 180, 95 157 C101 152, 95 151, 91 148 Z"
          fill={`url(#${uid}-ivory)`}
        />
        <path
          d="M263 145 C246 148, 224 158, 205 174 C196 182, 189 190, 180 192 L180 215 C219 205, 250 180, 265 157 C259 152, 265 151, 269 148 Z"
          fill="#F0E9DD"
        />
        <path
          d="M115 178 C137 192, 160 203, 180 215 C155 209, 131 196, 115 178 Z"
          fill="#DDD2C0"
          opacity="0.58"
        />
        <path
          d="M245 178 C223 192, 200 203, 180 215 C205 209, 229 196, 245 178 Z"
          fill="#CFC2AE"
          opacity="0.58"
        />
        <path d="M161 178 Q170 184 175 189" stroke="#9A3121" strokeWidth="1.6" strokeLinecap="round" opacity="0.30" fill="none" />
        <path d="M199 178 Q190 184 185 189" stroke="#822518" strokeWidth="1.6" strokeLinecap="round" opacity="0.30" fill="none" />
        <g fill="#7A6150" opacity="0.42">
          <circle cx="155" cy="195" r="0.95" />
          <circle cx="161" cy="198" r="0.95" />
          <circle cx="153" cy="200" r="0.9" />
          <circle cx="205" cy="195" r="0.95" />
          <circle cx="199" cy="198" r="0.95" />
          <circle cx="207" cy="200" r="0.9" />
        </g>

        {/* Eyes */}
        <g ref={eyeLayerRef} className="eye-track-layer">
          <g className="v35-eyes">{renderEyes(expr, uid)}</g>
        </g>

        {/* Glossy Sculpted Nose */}
        <path
          d="M169 191 Q180 187.5 191 191 Q192 197.2 186 201.8 Q180 205.2 174 201.8 Q168 197.2 169 191 Z"
          fill="#16110E"
        />
        <path d="M174 192.2 Q180 190 186 192.2" stroke="#6F6057" strokeWidth="2" strokeLinecap="round" fill="none" />
        <circle cx="174.8" cy="197.4" r="1.4" fill="#090706" />
        <circle cx="185.2" cy="197.4" r="1.4" fill="#090706" />
        <line x1="180" y1="202.8" x2="180" y2="207.8" stroke="#281E19" strokeWidth="1.6" strokeLinecap="round" opacity="0.75" />
        {renderMouth(expr)}
        {renderHeadgear(expr)}
      </g>
    </g>
  );

  if (headOnly) {
    return (
      <svg
        ref={svgRef}
        xmlns="http://www.w3.org/2000/svg"
        viewBox={viewBox}
        data-expr={expr}
        data-engine="v35"
        fill="none"
        overflow="visible"
        className={className}
        aria-hidden="true"
      >
        {defs}
        {headSvg}
        {/* Compact Cobalt Collar + Discret < > Diamond Clasp */}
        <path
          d="M142 211 C158 224, 202 224, 218 211 C220 221, 216 231, 207 236 C190 243, 170 243, 153 236 C144 231, 140 221, 142 211 Z"
          fill={`url(#${uid}-scarf)`}
        />
        <path
          d="M147 222 C164 231, 196 231, 213 222"
          stroke="#38BDF8"
          strokeWidth="1.15"
          strokeLinecap="round"
          fill="none"
          opacity="0.72"
        />
        <path d="M180 220 L189 229 L180 238 L171 229 Z" fill={`url(#${uid}-gold)`} />
        <path d="M180 220 L189 229 L180 229 Z" fill="#FFF3CA" opacity="0.88" />
        <path
          d="M177.2 226.8 L174.8 229 L177.2 231.2 M182.8 226.8 L185.2 229 L182.8 231.2"
          stroke="#102C47"
          strokeWidth="1.15"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        <circle cx="180" cy="229" r="1.45" fill="#38BDF8" className="v35-clasp-core" />
      </svg>
    );
  }

  return (
    <svg
      ref={svgRef}
      xmlns="http://www.w3.org/2000/svg"
      viewBox={viewBox}
      data-expr={expr}
      data-engine="v35"
      fill="none"
      overflow="visible"
      className={className}
      aria-hidden="true"
    >
      {defs}

      {/* Ambient ground shadow */}
      <ellipse className="v35-shadow" cx="180" cy="330" rx="54" ry="7" fill="#1F1A17" opacity="0.12" />

      <g transform={pose.body}>
        <g className="v35-root">
          {/* 1. Silky S-Brush Tail */}
          <g transform={pose.tail}>
            <g className="v35-tail">
              <path
                d="M198 278 C246 287, 306 254, 321 193 C329 158, 316 124, 295 111 C282 126, 276 149, 263 176 C249 203, 223 227, 195 245 Z"
                fill={`url(#${uid}-tail)`}
              />
              <path
                d="M198 278 C246 287, 306 254, 321 193 C299 221, 260 251, 198 263 Z"
                fill="#681B11"
                opacity="0.54"
              />
              <path
                d="M218 248 C252 224, 278 190, 292 149 C283 175, 265 208, 234 235 Z"
                fill="#F48A6A"
                opacity="0.52"
              />
              <path
                d="M228 240 C260 212, 282 178, 294 134"
                stroke="#FFC9A6"
                strokeWidth="1.5"
                strokeLinecap="round"
                opacity="0.42"
                fill="none"
              />
              <path
                d="M295 111 C316 124, 328 155, 319 189 C313 180, 307 177, 302 183 C298 173, 291 172, 286 179 C282 169, 279 142, 295 111 Z"
                fill={`url(#${uid}-ivory)`}
              />
              <path
                d="M304 122 C317 139, 323 162, 319 189 C312 180, 306 177, 300 181 C306 162, 308 141, 304 122 Z"
                fill="#DDD2C0"
                opacity="0.56"
              />
              <path
                d="M296 118 C292 134, 290 151, 292 166"
                stroke="#FFFFFF"
                strokeWidth="1.8"
                strokeLinecap="round"
                opacity="0.68"
              />
            </g>
          </g>

          {/* 2. Hind Legs */}
          <g transform={pose.legL}>
            <g className="v35-leg-l">
              <path
                d="M148 270 C142 281, 144 297, 147 314 C148 319, 157 320, 161 315 C163 300, 164 285, 162 271 Z"
                fill={`url(#${uid}-stocking)`}
              />
              <path d="M145 292 Q153 295 162 291 L162 294 Q153 298 145 295 Z" fill="#F5EEE3" opacity="0.54" />
              <path d="M145 312 C136 317, 137 325, 149 325 C159 325, 164 321, 162 312 Z" fill="#16110E" />
              <path d="M145 319 L144 324 M152 319 L152 324" stroke="#453A33" strokeWidth="1.25" strokeLinecap="round" />
            </g>
          </g>
          <g transform={pose.legR}>
            <g className="v35-leg-r">
              <path
                d="M212 270 C218 281, 216 297, 213 314 C212 319, 203 320, 199 315 C197 300, 196 285, 198 271 Z"
                fill={`url(#${uid}-stocking)`}
              />
              <path d="M215 292 Q207 295 198 291 L198 294 Q207 298 215 295 Z" fill="#EAE2D4" opacity="0.46" />
              <path d="M215 312 C224 317, 223 325, 211 325 C201 325, 196 321, 198 312 Z" fill="#16110E" />
              <path d="M215 319 L216 324 M208 319 L208 324" stroke="#453A33" strokeWidth="1.25" strokeLinecap="round" />
            </g>
          </g>

          {/* 3. Torso & Ivory Chest Ruff */}
          <g className="v35-body">
            <path
              d="M149 207 C142 225, 139 257, 146 283 C154 292, 206 292, 214 283 C221 257, 218 225, 211 207 C200 199, 160 199, 149 207 Z"
              fill={`url(#${uid}-coat)`}
            />
            <path
              d="M180 201 C195 201, 205 203, 211 207 C218 225, 221 257, 214 283 C208 289, 196 291, 180 291 Z"
              fill="#731F14"
              opacity="0.34"
            />
            <path
              d="M159 210 C155 234, 159 262, 169 275 L173 270 L176 280 L180 286 L184 280 L187 270 L191 275 C201 262, 205 234, 201 210 Z"
              fill={`url(#${uid}-ivory)`}
            />
            <path
              d="M180 210 L201 210 C205 234, 201 262, 191 275 L187 270 L184 280 L180 286 Z"
              fill="#DDD2C0"
              opacity="0.44"
            />
            <path d="M148 218 Q180 235 212 218 L210 226 Q180 241 150 226 Z" fill="#5A2218" opacity="0.24" />
          </g>

          {/* 4. Cobalt Scarf + Discret Micro-Circuit Seam & < > Clasp */}
          <g className="v35-scarf">
            <g className="v35-scarf-tail">
              <path
                d="M158 218 C151 238, 146 258, 149 273 C156 277, 165 272, 169 261 C173 248, 174 233, 173 219 Z"
                fill={`url(#${uid}-scarf)`}
              />
              <path d="M158 220 C153 238, 149 253, 151 267" stroke="#5393CA" strokeWidth="1.8" strokeLinecap="round" opacity="0.52" />
              <path d="M166 226 L163 252 L159 258" stroke="#38BDF8" strokeWidth="1.05" strokeLinecap="round" fill="none" opacity="0.62" />
              <circle cx="159" cy="258" r="1.25" fill="#F8CD72" />
              <path d="M150 268 Q158 271 166 264" stroke="#0F263E" strokeWidth="1.6" strokeLinecap="round" opacity="0.6" />
            </g>
            <path
              d="M140 197 C157 214, 203 214, 220 197 C225 206, 223 218, 212 224 C194 234, 166 234, 148 224 C137 218, 135 206, 140 197 Z"
              fill={`url(#${uid}-scarf)`}
            />
            <path d="M146 207 C164 219, 196 219, 214 207" stroke="#508EC4" strokeWidth="1.8" strokeLinecap="round" fill="none" opacity="0.48" />
            <path
              d="M180 212 C197 212, 211 205, 220 197 C225 206, 223 218, 212 224 C200 231, 188 232, 180 232 Z"
              fill="#0D263E"
              opacity="0.42"
            />
            <path
              className="v35-circuit-trace"
              d="M145 212 C162 223, 196 223, 214 211"
              stroke="#38BDF8"
              strokeWidth="1.15"
              strokeLinecap="round"
              fill="none"
              opacity="0.72"
            />
            <circle cx="145" cy="212" r="1.45" fill="#38BDF8" opacity="0.82" />
            <circle cx="214" cy="211" r="1.45" fill="#38BDF8" opacity="0.82" />
            <path d="M162 210 L171.5 220 L162 230 L152.5 220 Z" fill={`url(#${uid}-gold)`} />
            <path d="M162 210 L171.5 220 L162 220 Z" fill="#FFF5D1" opacity="0.88" />
            <path d="M162 230 L152.5 220 L162 220 Z" fill="#8D580A" opacity="0.46" />
            <path
              d="M158.9 217.6 L156.4 220 L158.9 222.4 M165.1 217.6 L167.6 220 L165.1 222.4"
              stroke="#102C47"
              strokeWidth="1.2"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
            <circle cx="162" cy="220" r="1.55" fill="#38BDF8" className="v35-clasp-core" />
          </g>

          {/* 5. Forelimbs */}
          <g transform={pose.armL}>
            <g className="v35-arm-l">
              <path
                d="M146 212 C131 221, 118 237, 110 257 C113 262, 121 262, 126 256 C134 244, 142 233, 149 223 Z"
                fill={`url(#${uid}-stocking)`}
              />
              <path d="M115 245 Q122 249 129 246 L127 249 Q120 252 113 248 Z" fill="#F5EEE3" opacity="0.64" />
              <path d="M109 255 C101 260, 100 270, 108 273 C115 275, 123 268, 125 256 Z" fill="#16110E" />
              <path d="M106 266 L104 270 M111 268 L110 272" stroke="#453A33" strokeWidth="1.2" strokeLinecap="round" />
              <ellipse cx="111" cy="262" rx="3" ry="1.4" transform="rotate(-28 111 262)" fill="#4D4139" opacity="0.6" />
            </g>
          </g>
          <g transform={pose.armR}>
            <g className="v35-arm-r">
              <path
                d="M214 212 C229 221, 242 237, 250 257 C247 262, 239 262, 234 256 C226 244, 218 233, 211 223 Z"
                fill={`url(#${uid}-stocking)`}
              />
              <path d="M245 245 Q238 249 231 246 L233 249 Q240 252 247 248 Z" fill="#EAE2D4" opacity="0.58" />
              <path d="M251 255 C259 260, 260 270, 252 273 C245 275, 237 268, 235 256 Z" fill="#16110E" />
              <path d="M254 266 L256 270 M249 268 L250 272" stroke="#453A33" strokeWidth="1.2" strokeLinecap="round" />
              <ellipse cx="249" cy="262" rx="3" ry="1.4" transform="rotate(28 249 262)" fill="#4D4139" opacity="0.6" />
            </g>
          </g>

          {renderHandProp(expr)}

          {/* 6. Head */}
          {headSvg}

          {/* 7. Ambient Prop */}
          <g className="v35-prop">{renderProp(expr)}</g>
        </g>
      </g>
    </svg>
  );
};
