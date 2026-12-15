import React from 'react';
import { hc } from '../utils/helpers';

export const CarSVG = ({ bH, mH, brH }) => {
  const bc = hc(bH), mc = hc(mH), brc = hc(brH);
  return (
    <svg viewBox="0 0 580 260" fill="none" xmlns="http://www.w3.org/2000/svg">
      <defs>
        <radialGradient id="shadow" cx="50%" cy="100%" r="50%"><stop offset="0%" stopColor={hc((bH+mH+brH)/3)} stopOpacity="0.15"/><stop offset="100%" stopColor="transparent"/></radialGradient>
        <linearGradient id="body" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stopColor="#1a2235"/><stop offset="100%" stopColor="#0d111a"/></linearGradient>
        <linearGradient id="roof" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stopColor="#151c29"/><stop offset="100%" stopColor="#0a0e17"/></linearGradient>
        <filter id="glow-car"><feGaussianBlur stdDeviation="3.5" result="b"/><feMerge><feMergeNode in="b"/><feMergeNode in="SourceGraphic"/></feMerge></filter>
        <filter id="soft"><feGaussianBlur stdDeviation="6" result="b"/><feMerge><feMergeNode in="b"/><feMergeNode in="SourceGraphic"/></feMerge></filter>
      </defs>
      <ellipse cx="290" cy="240" rx="230" ry="16" fill="url(#shadow)"/>
      <path d="M60 175 L58 148 Q60 118 92 114 L168 88 Q210 66 290 64 Q370 66 412 88 L488 114 Q520 118 522 148 L522 175 Q522 192 500 194 L80 194 Q60 192 60 175Z" fill="url(#body)" stroke="#1e2a3d" strokeWidth="1.5"/>
      <path d="M172 114 Q210 60 290 56 Q370 60 408 114Z" fill="url(#roof)" stroke="#1e2a3d" strokeWidth="1"/>
      <path d="M182 114 Q218 64 290 58 Q290 58 182 114Z" fill="rgba(20,184,166,0.07)" stroke={bc} strokeWidth="0.8" filter="url(#glow-car)"/>
      <path d="M182 114 Q218 64 290 58 L350 114Z" fill="rgba(20,184,166,0.05)" stroke="rgba(20,184,166,0.2)" strokeWidth="0.8"/>
      <path d="M350 114 Q385 64 408 114Z" fill="rgba(99,102,241,0.05)" stroke="rgba(99,102,241,0.2)" strokeWidth="0.8"/>
      <line x1="238" y1="88" x2="236" y2="194" stroke="#1e2a3d" strokeWidth="1.5"/>
      <line x1="342" y1="84" x2="342" y2="194" stroke="#1e2a3d" strokeWidth="1.5"/>
      <rect x="252" y="148" width="22" height="5" rx="2.5" fill="#252d3d"/>
      <rect x="356" y="148" width="22" height="5" rx="2.5" fill="#252d3d"/>
      <rect x="135" y="176" width="310" height="18" rx="6" fill="#0d111a" stroke={bc} strokeWidth="1.2" filter="url(#glow-car)"/>
      <rect x="145" y="180" width={`${(bH/100)*290}`} height="10" rx="4" fill={bc} opacity="0.35" style={{transition:'width 1.2s ease'}}/>
      <text x="290" y="189" textAnchor="middle" fill={bc} fontSize="8" fontFamily="JetBrains Mono, monospace" fontWeight="700" letterSpacing="1">⚡ BATTERY  {Math.round(bH)}%</text>
      <ellipse cx="290" cy="152" rx="28" ry="16" fill={mc} opacity="0.06" filter="url(#soft)"/>
      <circle cx="290" cy="152" r="8" fill="none" stroke={mc} strokeWidth="1.2" filter="url(#glow-car)"/>
      <circle cx="290" cy="152" r="3" fill={mc} opacity="0.8"/>
      <path d="M516 138 Q526 142 526 150 Q526 158 516 162 L508 158 L508 142Z" fill="#ffd700" opacity="0.8" filter="url(#soft)"/>
      <path d="M64 138 Q54 142 54 150 Q54 158 64 162 L72 158 L72 142Z" fill="rgba(147,197,253,0.7)" filter="url(#soft)"/>
      <path d="M95 155 Q200 149 290 148 Q380 149 487 155" stroke={hc((bH+mH+brH)/3)} strokeWidth="1" opacity="0.3" filter="url(#glow-car)"/>
      <path d="M82 194 Q82 156 130 156 Q178 156 178 194" fill="#0a0e17" stroke="#1e2a3d" strokeWidth="1.2"/>
      <path d="M402 194 Q402 156 450 156 Q498 156 498 194" fill="#0a0e17" stroke="#1e2a3d" strokeWidth="1.2"/>
      {[130, 450].map((cx, i) => (
        <g key={i}>
          <circle cx={cx} cy={204} r={35} fill="#080c13" stroke="#1e2a3d" strokeWidth="7"/>
          <circle cx={cx} cy={204} r={23} fill="none" stroke={brc} strokeWidth="2.5" filter="url(#glow-car)"/>
          <circle cx={cx} cy={204} r={9} fill={brc} opacity="0.7" filter="url(#glow-car)"/>
          {[0,45,90,135,180,225,270,315].map(d => (
            <line key={d} x1={cx+9*Math.cos(d*Math.PI/180)} y1={204+9*Math.sin(d*Math.PI/180)} x2={cx+22*Math.cos(d*Math.PI/180)} y2={204+22*Math.sin(d*Math.PI/180)} stroke={brc} strokeWidth="1.2" opacity="0.5"/>
          ))}
        </g>
      ))}
      <line x1="50" y1="239" x2="530" y2="239" stroke="rgba(20,184,166,0.06)" strokeWidth="1"/>
    </svg>
  );
};

export const BikeSVG = ({ bH, mH, brH }) => {
  const bc = hc(bH), mc = hc(mH), brc = hc(brH);
  return (
    <svg viewBox="0 0 500 260" fill="none">
      <defs><filter id="gb"><feGaussianBlur stdDeviation="3" result="b"/><feMerge><feMergeNode in="b"/><feMergeNode in="SourceGraphic"/></feMerge></filter><radialGradient id="bgshadow" cx="50%" cy="100%" r="50%"><stop offset="0%" stopColor={hc((bH+mH+brH)/3)} stopOpacity="0.12"/><stop offset="100%" stopColor="transparent"/></radialGradient></defs>
      <ellipse cx="250" cy="234" rx="180" ry="12" fill="url(#bgshadow)"/>
      {[120, 380].map((cx, i) => (<g key={i}><circle cx={cx} cy={185} r={52} fill="#080c13" stroke="#1e2a3d" strokeWidth="9"/><circle cx={cx} cy={185} r={38} fill="none" stroke={brc} strokeWidth="2.5" filter="url(#gb)"/><circle cx={cx} cy={185} r={12} fill={brc} opacity="0.7" filter="url(#gb)"/>{[0,60,120,180,240,300].map(d => (<line key={d} x1={cx+12*Math.cos(d*Math.PI/180)} y1={185+12*Math.sin(d*Math.PI/180)} x2={cx+37*Math.cos(d*Math.PI/180)} y2={185+37*Math.sin(d*Math.PI/180)} stroke={brc} strokeWidth="1.5" opacity="0.45"/>))}</g>))}
      <path d="M120 185 L210 110 L320 108 L380 185" stroke="#1e2a3d" strokeWidth="12" strokeLinecap="round" strokeLinejoin="round"/>
      <path d="M120 185 L210 110 L320 108 L380 185" stroke={mc} strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" filter="url(#gb)"/>
      <rect x="190" y="93" width="120" height="38" rx="8" fill="#0d111a" stroke={bc} strokeWidth="1.5" filter="url(#gb)"/>
      <rect x="198" y="101" width={`${(bH/100)*104}`} height="22" rx="5" fill={bc} opacity="0.3" style={{transition:'width 1.2s ease'}}/>
      <text x="250" y="116" textAnchor="middle" fill={bc} fontSize="9" fontFamily="JetBrains Mono, monospace" fontWeight="700">⚡ {Math.round(bH)}%</text>
      <line x1="305" y1="108" x2="328" y2="78" stroke="#1e2a3d" strokeWidth="10" strokeLinecap="round"/>
      <line x1="305" y1="108" x2="328" y2="78" stroke={mc} strokeWidth="2" strokeLinecap="round" filter="url(#gb)"/>
      <line x1="318" y1="70" x2="338" y2="88" stroke={mc} strokeWidth="3" strokeLinecap="round" filter="url(#gb)"/>
      <path d="M195 110 Q250 100 305 108" stroke="#1a2030" strokeWidth="8" strokeLinecap="round"/>
      <line x1="50" y1="237" x2="450" y2="237" stroke="rgba(20,184,166,0.06)" strokeWidth="1"/>
    </svg>
  );
};

export const TruckSVG = ({ bH, mH, brH }) => {
  const bc = hc(bH), mc = hc(mH), brc = hc(brH);
  return (
    <svg viewBox="0 0 600 260" fill="none">
      <defs><filter id="gt"><feGaussianBlur stdDeviation="3.5" result="b"/><feMerge><feMergeNode in="b"/><feMergeNode in="SourceGraphic"/></feMerge></filter><linearGradient id="tbody" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stopColor="#161c28"/><stop offset="100%" stopColor="#0c1018"/></linearGradient></defs>
      <ellipse cx="300" cy="234" rx="256" ry="12" fill="rgba(20,184,166,0.07)"/>
      <rect x="28" y="98" width="320" height="100" rx="6" fill="url(#tbody)" stroke="#1e2a3d" strokeWidth="1.5"/>
      <path d="M348 98 L388 52 L520 52 L558 98 L558 198 L348 198Z" fill="url(#tbody)" stroke="#1e2a3d" strokeWidth="1.5"/>
      <path d="M362 98 L394 58 L510 58 L544 98Z" fill="rgba(20,184,166,0.07)" stroke={bc} strokeWidth="1" filter="url(#gt)"/>
      <rect x="40" y="112" width="296" height="50" rx="6" fill="#0a0e17" stroke={bc} strokeWidth="1.2" filter="url(#gt)"/>
      <rect x="48" y="120" width={`${(bH/100)*280}`} height="34" rx="4" fill={bc} opacity="0.22" style={{transition:'width 1.2s ease'}}/>
      <text x="188" y="141" textAnchor="middle" fill={bc} fontSize="10" fontFamily="JetBrains Mono, monospace" fontWeight="700" letterSpacing="1">⚡ BATTERY PACK  {Math.round(bH)}%</text>
      <rect x="348" y="140" width="130" height="40" rx="5" fill="#0a0e17" stroke={mc} strokeWidth="1.2" filter="url(#gt)"/>
      <text x="413" y="164" textAnchor="middle" fill={mc} fontSize="9" fontFamily="JetBrains Mono, monospace" fontWeight="700">⚙ MOTOR</text>
      <rect x="548" y="130" width="16" height="22" rx="4" fill="#ffd700" opacity="0.75" filter="url(#gt)"/>
      {[100, 210, 400, 500].map((cx, i) => (<g key={i}><circle cx={cx} cy={206} r={30} fill="#080c13" stroke="#1e2a3d" strokeWidth="7"/><circle cx={cx} cy={206} r={19} fill="none" stroke={brc} strokeWidth="2.5" filter="url(#gt)"/><circle cx={cx} cy={206} r={7} fill={brc} opacity="0.7" filter="url(#gt)"/>{[0,60,120,180,240,300].map(d => (<line key={d} x1={cx+7*Math.cos(d*Math.PI/180)} y1={206+7*Math.sin(d*Math.PI/180)} x2={cx+18*Math.cos(d*Math.PI/180)} y2={206+18*Math.sin(d*Math.PI/180)} stroke={brc} strokeWidth="1.2" opacity="0.4"/>))}</g>))}
      <line x1="20" y1="238" x2="580" y2="238" stroke="rgba(20,184,166,0.06)" strokeWidth="1"/>
    </svg>
  );
};

export const RoadCarSVG = ({ color = '#14b8a6', vehicleType = 'car' }) => {
  if (vehicleType === 'bike') {
    return (
      <svg width="140" height="68" viewBox="0 0 200 90" fill="none">
        <ellipse cx="100" cy="84" rx="70" ry="5" fill="rgba(0,0,0,0.35)" />
        {[46, 152].map((cx, i) => (
          <g key={i}>
            <circle cx={cx} cy={64} r={19} fill="#080c13" stroke="#1e2a3d" strokeWidth="5" />
            <circle cx={cx} cy={64} r={12} fill="none" stroke={color} strokeWidth="1.8" />
            <circle cx={cx} cy={64} r={4} fill={color} opacity="0.7" />
          </g>
        ))}
        <path d="M46 64 L85 34 L132 33 L152 64" stroke="#1e2a3d" strokeWidth="8" strokeLinecap="round" strokeLinejoin="round" />
        <path d="M46 64 L85 34 L132 33 L152 64" stroke={color} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
        <rect x="78" y="28" width="46" height="16" rx="5" fill="#111828" stroke={color} strokeWidth="1" />
        <circle cx="158" cy="34" r="4" fill="#ffd700" opacity="0.85" />
      </svg>
    );
  }
  if (vehicleType === 'truck') {
    return (
      <svg width="175" height="72" viewBox="0 0 240 96" fill="none">
        <ellipse cx="120" cy="90" rx="95" ry="5" fill="rgba(0,0,0,0.35)" />
        <rect x="18" y="32" width="128" height="44" rx="5" fill="#111828" stroke="#1e2a3d" strokeWidth="1.5" />
        <path d="M146 32 L166 18 L210 18 L224 40 L224 76 L146 76 Z" fill="#161f30" stroke="#1e2a3d" strokeWidth="1.5" />
        <path d="M156 38 L170 22 L205 22 L218 38 Z" fill={color + '18'} stroke={color + '55'} strokeWidth="0.9" />
        <rect x="26" y="42" width="112" height="22" rx="4" fill="#0a0e17" stroke={color} strokeWidth="1" />
        <text x="82" y="56" textAnchor="middle" fill={color + '90'} fontSize="7" fontFamily="JetBrains Mono,monospace">EV TRUCK</text>
        <ellipse cx="222" cy="58" rx="5" ry="4" fill="#ffd700" opacity="0.85" />
        {[46, 94, 166, 204].map((cx, i) => (
          <g key={i}>
            <circle cx={cx} cy={78} r={12} fill="#080c13" stroke="#1e2a3d" strokeWidth="4" />
            <circle cx={cx} cy={78} r={7} fill="none" stroke={color} strokeWidth="1.5" />
          </g>
        ))}
      </svg>
    );
  }
  return (
    <svg width="160" height="68" viewBox="0 0 220 90" fill="none">
      <ellipse cx="110" cy="85" rx="85" ry="5" fill="rgba(0,0,0,0.35)"/>
      <rect x="22" y="50" width="176" height="26" rx="6" fill="#111828"/>
      <path d="M58,50 Q68,22 88,20 L138,20 Q158,22 165,50 Z" fill="#161f30"/>
      <path d="M70,48 Q74,26 90,24 L132,24 Q148,26 150,48 Z" fill={color+'18'} stroke={color+'55'} strokeWidth="0.8"/>
      <path d="M166,50 L188,54 L188,66 L166,66 Z" fill="#111828"/>
      <path d="M54,50 L32,54 L32,66 L54,66 Z" fill="#111828"/>
      <ellipse cx="194" cy="60" rx="7" ry="4" fill="#ffd700" opacity="0.85"/>
      <ellipse cx="26" cy="60" rx="7" ry="4" fill="#ff3344" opacity="0.8"/>
      <line x1="110" y1="50" x2="110" y2="76" stroke={color+'25'} strokeWidth="1"/>
      {[130, 450].slice(0,2).map((_, i) => {
        const cx = i === 0 ? 168 : 53;
        return <g key={i}>
          <circle cx={cx} cy={74} r={13} fill="#080c13" stroke="#1e2a3d" strokeWidth="5"/>
          <circle cx={cx} cy={74} r={8} fill="none" stroke={color} strokeWidth="1.5"/>
          <circle cx={cx} cy={74} r={3} fill={color} opacity="0.7"/>
        </g>;
      })}
      <text x="110" y="65" textAnchor="middle" fill={color+'60'} fontSize="6" fontFamily="JetBrains Mono,monospace" letterSpacing="1">Vahan_AiQ</text>
    </svg>
  );
};
