import React, { useEffect, useRef } from 'react';

export const Gauge2 = ({ value = 0, size = 100, label, color }) => {
  const r = size / 2 - 7, c = 2 * Math.PI * r;
  const dash = Math.max(0, Math.min(1, value / 100)) * c;
  return (
    <div className="cgauge">
      <svg width={size} height={size}>
        <circle cx={size/2} cy={size/2} r={r} fill="none" stroke="rgba(255,255,255,0.04)" strokeWidth="5"/>
        <circle cx={size/2} cy={size/2} r={r} fill="none" stroke={color} strokeWidth="5"
          strokeDasharray={`${dash} ${c}`} strokeLinecap="round"
          transform={`rotate(-90 ${size/2} ${size/2})`}
          style={{transition:'stroke-dasharray 1.3s cubic-bezier(.16,1,.3,1)', filter:`drop-shadow(0 0 4px ${color}88)`}}/>
        <text x={size/2} y={size/2-3} textAnchor="middle" fill={color} fontSize={size<90?"14":"17"} fontWeight="700" fontFamily="JetBrains Mono, monospace">{Math.round(value)}</text>
        <text x={size/2} y={size/2+11} textAnchor="middle" fill="rgba(90,100,120,0.9)" fontSize="9" fontFamily="JetBrains Mono, monospace">%</text>
      </svg>
      <span className="cgauge-label">{label}</span>
    </div>
  );
};

export const LiveGauge = ({ value, max, label, color, unit }) => {
  const size = 82, r = 33, c = 2 * Math.PI * r;
  const pct = Math.max(0, Math.min(1, value / max));
  const dash = pct * c;
  return (
    <div className="live-cgauge">
      <svg width={size} height={size}>
        <circle cx={size/2} cy={size/2} r={r} fill="none" stroke="rgba(255,255,255,0.04)" strokeWidth="5"/>
        <circle cx={size/2} cy={size/2} r={r} fill="none" stroke={color} strokeWidth="5"
          strokeDasharray={`${dash} ${c}`} strokeLinecap="round"
          transform={`rotate(-90 ${size/2} ${size/2})`}
          style={{transition:'stroke-dasharray 0.4s ease', filter:`drop-shadow(0 0 3px ${color}66)`}}/>
        <text x={size/2} y={size/2-2} textAnchor="middle" fill={color} fontSize="13" fontWeight="700" fontFamily="JetBrains Mono,monospace">{Math.round(value)}</text>
        <text x={size/2} y={size/2+10} textAnchor="middle" fill="rgba(90,100,120,0.9)" fontSize="8" fontFamily="JetBrains Mono,monospace">{unit}</text>
      </svg>
      <span className="live-cgauge-label">{label}</span>
    </div>
  );
};

export const SimChart = ({ data }) => {
  const canvasRef = useRef(null);
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || data.length < 2) return;
    const W = canvas.offsetWidth, H = 100;
    canvas.width = W; canvas.height = H;
    const ctx = canvas.getContext('2d');
    ctx.clearRect(0, 0, W, H);
    const pad = { t: 8, b: 18, l: 26, r: 8 };
    const cw = W - pad.l - pad.r, ch = H - pad.t - pad.b;
    const last = data[data.length - 1];
    const col = last >= 70 ? '#10b981' : last >= 40 ? '#f59e0b' : '#ef4444';
    ctx.strokeStyle = 'rgba(30,37,48,0.6)';
    [0, 50, 100].forEach(v => {
      const y = pad.t + ch * (1 - v / 100);
      ctx.beginPath(); ctx.moveTo(pad.l, y); ctx.lineTo(pad.l + cw, y); ctx.stroke();
      ctx.fillStyle = 'rgba(90,100,120,0.5)'; ctx.font = '8px JetBrains Mono'; ctx.textAlign = 'right';
      ctx.fillText(v, pad.l - 2, y + 3);
    });
    const pts = data.map((v, i) => [pad.l + (i / (Math.max(data.length - 1, 1))) * cw, pad.t + ch - (v / 100) * ch]);
    const grad = ctx.createLinearGradient(0, pad.t, 0, pad.t + ch);
    grad.addColorStop(0, col + '45'); grad.addColorStop(1, col + '05');
    ctx.beginPath();
    ctx.moveTo(pts[0][0], pad.t + ch);
    pts.forEach(([x, y]) => ctx.lineTo(x, y));
    ctx.lineTo(pts[pts.length - 1][0], pad.t + ch);
    ctx.closePath(); ctx.fillStyle = grad; ctx.fill();
    ctx.beginPath();
    pts.forEach(([x, y], i) => i === 0 ? ctx.moveTo(x, y) : ctx.lineTo(x, y));
    ctx.strokeStyle = col; ctx.lineWidth = 2; ctx.stroke();
    const lp = pts[pts.length - 1];
    ctx.beginPath(); ctx.arc(lp[0], lp[1], 4, 0, Math.PI * 2);
    ctx.fillStyle = col; ctx.fill();
  }, [data]);
  return <canvas ref={canvasRef} style={{ width: '100%', height: 100, display: 'block' }} />;
};
