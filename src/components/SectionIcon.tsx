const illustrations: Record<string, string> = {
  '⏰': 'clock', '🧠': 'brain', '🌧️': 'cloud', '💪': 'rocket', '📝': 'exam', '🤝': 'contract',
}

export function SectionIcon({ icon }: { icon?: string }) {
  const illustration = icon && illustrations[icon]
  if (!illustration) return <>{icon || '📘'}</>
  return (
    <svg viewBox="0 0 110 96" fill="none" stroke="currentColor"
      strokeWidth="3.3" strokeLinecap="round" strokeLinejoin="round">
      <use href={`/images/lessons.svg#${illustration}`} />
    </svg>
  )
}
