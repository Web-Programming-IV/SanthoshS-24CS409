import type { ButtonHTMLAttributes, ReactNode } from 'react'

type SectionHeaderProps = { eyebrow?: string; title: string; subtitle?: string; action?: ReactNode }

export function SectionHeader({ eyebrow, title, subtitle, action }: SectionHeaderProps) {
  return <div className="workout-section-header"><div>{eyebrow && <div className="workout-eyebrow">{eyebrow}</div>}<h1>{title}</h1>{subtitle && <p>{subtitle}</p>}</div>{action}</div>
}

export function PrimaryButton({ children, className = '', ...props }: ButtonHTMLAttributes<HTMLButtonElement>) {
  return <button {...props} className={`workout-primary-button ${className}`}>{children}</button>
}

export function SecondaryButton({ children, className = '', ...props }: ButtonHTMLAttributes<HTMLButtonElement>) {
  return <button {...props} className={`workout-secondary-button ${className}`}>{children}</button>
}

export function WorkoutBadge({ children }: { children: ReactNode }) {
  return <span className="workout-badge">{children}</span>
}

export function DifficultyBadge({ children }: { children: ReactNode }) {
  return <span className="difficulty-badge">{children}</span>
}

export function ProgressBar({ value, label }: { value: number; label?: string }) {
  return <div className="workout-progress" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.min(100, Math.max(0, value))} aria-label={label}><span style={{ width: `${Math.min(100, Math.max(0, value))}%` }} /></div>
}

export function ImageCard({ image, alt, fallback, title, meta, badge, onClick, actionLabel }: { image: string; alt: string; fallback: string; title: string; meta?: string; badge?: string; onClick?: () => void; actionLabel?: string }) {
  const content = <div className="workout-image-copy"><h3>{title}</h3>{meta && <span>{meta}</span>}{badge && <span className="image-card-badge">{badge}</span>}</div>
  return <article className={`workout-image-card ${onClick ? 'is-interactive' : ''}`}><img src={image} alt={onClick ? '' : alt} loading="lazy" decoding="async" onError={event => { event.currentTarget.onerror = null; event.currentTarget.src = fallback }} /><div className="workout-image-overlay" />{onClick ? <button type="button" className="workout-image-card-button" onClick={onClick} aria-label={actionLabel ?? `View ${title}`}>{content}<span className="image-card-alt sr-only">{alt}</span></button> : content}</article>
}

export function LoadingState({ children = 'Loading workouts…' }: { children?: ReactNode }) {
  return <div className="workout-empty-state" role="status"><span className="workout-loading-dot" />{children}</div>
}

export function EmptyState({ title, children }: { title: string; children?: ReactNode }) {
  return <div className="workout-empty-state"><strong>{title}</strong>{children && <span>{children}</span>}</div>
}
