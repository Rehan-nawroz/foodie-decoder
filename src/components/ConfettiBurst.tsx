import { useMemo, type CSSProperties } from 'react'
import { cx } from './ui'

interface Piece {
  dx: number
  dy: number
  rot: number
  delay: number
  color: 'ink' | 'purple' | 'white'
}

export function ConfettiBurst({ count = 28 }: { count?: number }) {
  const pieces = useMemo<Piece[]>(() => {
    return Array.from({ length: count }, (_, index) => {
      const angle = (index / count) * Math.PI * 2 + (index % 3) * 0.18
      const distance = 120 + ((index * 37) % 150)
      const color: Piece['color'] = index % 3 === 0 ? 'ink' : index % 3 === 1 ? 'purple' : 'white'
      return {
        dx: Math.cos(angle) * distance,
        dy: Math.sin(angle) * distance - 70,
        rot: 160 + ((index * 53) % 420),
        delay: (index % 5) * 24,
        color,
      }
    })
  }, [count])

  return (
    <div className="confetti-burst" aria-hidden="true">
      {pieces.map((piece, index) => (
        <span
          key={index}
          className={cx(
            'confetti-piece',
            piece.color === 'ink'
              ? 'confetti-ink'
              : piece.color === 'purple'
                ? 'confetti-purple'
                : 'confetti-white',
          )}
          style={
            {
              '--dx': `${piece.dx.toFixed(1)}px`,
              '--dy': `${piece.dy.toFixed(1)}px`,
              '--rot': `${piece.rot}deg`,
              '--delay': `${piece.delay}ms`,
            } as CSSProperties
          }
        />
      ))}
    </div>
  )
}
