export function ProgressBar({ index, total }: { index: number; total: number }) {
  const pct = ((index + 1) / total) * 100
  return (
    <div className="progress" aria-label={`Ruutu ${index + 1} / ${total}`}>
      <div className="progress-track">
        <div className="progress-fill" style={{ width: `${pct}%` }} />
      </div>
      <span className="progress-text">
        {index + 1} / {total}
      </span>
    </div>
  )
}
