/** Stories-style progress: one segment per slide of the section. */
export function ProgressBar({ index, total }: { index: number; total: number }) {
  return (
    <div className="progress" aria-label={`Ruutu ${index + 1} / ${total}`}>
      <div className="progress-segments" aria-hidden="true">
        {Array.from({ length: total }, (_, i) => (
          <span
            key={i}
            className={`progress-seg${i < index ? ' done' : i === index ? ' current' : ''}`}
          />
        ))}
      </div>
      <span className="progress-text">
        {index + 1} / {total}
      </span>
    </div>
  )
}
