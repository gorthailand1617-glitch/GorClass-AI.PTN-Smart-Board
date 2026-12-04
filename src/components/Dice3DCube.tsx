import { useEffect, useRef, useState } from 'react';

const FACE_PIP_MAP: Record<number, number[]> = {
  1: [4],
  2: [0, 8],
  3: [0, 4, 8],
  4: [0, 2, 6, 8],
  5: [0, 2, 4, 6, 8],
  6: [0, 2, 3, 5, 6, 8],
};

// Target Euler angles so face `value` points straight toward viewer (rotateZ=0)
const VALUE_TARGET_ANGLES: Record<number, { x: number; y: number }> = {
  1: { x: 0, y: 0 },
  2: { x: -90, y: 0 },
  3: { x: 0, y: -90 },
  4: { x: 0, y: 90 },
  5: { x: 90, y: 0 },
  6: { x: 180, y: 0 },
};

function DiceFace({ value, className }: { value: number; className: string }) {
  const activeCells = new Set(FACE_PIP_MAP[value] ?? [4]);
  const isRedPip = value === 1 || value === 4;
  return (
    <div className={`dice-face ${className}`}>
      {Array.from({ length: 9 }, (_, i) => (
        <span key={i} className="flex items-center justify-center">
          {activeCells.has(i) && (
            <span
              className={`block rounded-full shadow-inner ${
                value === 1
                  ? 'h-3.5 w-3.5 bg-rose-600'
                  : isRedPip
                    ? 'h-2.5 w-2.5 bg-rose-600'
                    : 'h-2.5 w-2.5 bg-slate-900'
              }`}
            />
          )}
        </span>
      ))}
    </div>
  );
}

interface Dice3DCubeProps {
  value: number;
  rollNonce: number;
  index: number;
  onClick?: () => void;
}

export function Dice3DCube({ value, rollNonce, index, onClick }: Dice3DCubeProps) {
  const [turns, setTurns] = useState(0);
  const [hopping, setHopping] = useState(false);
  const prevNonceRef = useRef(rollNonce);

  useEffect(() => {
    if (rollNonce !== prevNonceRef.current) {
      prevNonceRef.current = rollNonce;
      setTurns((t) => t + 1);
      setHopping(true);
      const tid = window.setTimeout(() => setHopping(false), 880);
      return () => window.clearTimeout(tid);
    }
  }, [rollNonce]);

  const target = VALUE_TARGET_ANGLES[value] ?? VALUE_TARGET_ANGLES[1];
  const spinX = target.x + turns * 360 * (index % 2 === 0 ? 2 : -2);
  const spinY = target.y + turns * 360 * (index % 2 === 0 ? 2 : 3);

  return (
    <button
      type="button"
      onClick={onClick}
      disabled={!onClick}
      title={onClick ? 'คลิกเพื่อทอยลูกเต๋า' : undefined}
      className={`dice-scene relative focus:outline-none ${
        onClick ? 'cursor-pointer hover:scale-105 transition-transform' : 'cursor-default'
      } ${hopping ? 'dice-hop-active' : ''}`}
    >
      <div
        className="dice-cube"
        style={{
          transform: `rotateX(${spinX}deg) rotateY(${spinY}deg)`,
        }}
      >
        <DiceFace value={1} className="dice-face-front" />
        <DiceFace value={6} className="dice-face-back" />
        <DiceFace value={3} className="dice-face-right" />
        <DiceFace value={4} className="dice-face-left" />
        <DiceFace value={2} className="dice-face-top" />
        <DiceFace value={5} className="dice-face-bottom" />
      </div>
      <div
        aria-hidden
        className={`pointer-events-none mx-auto mt-2 h-2 w-12 rounded-full bg-cyan-400/25 blur-sm transition-transform duration-300 ${
          hopping ? 'scale-75 opacity-40' : 'scale-100 opacity-80'
        }`}
      />
    </button>
  );
}
