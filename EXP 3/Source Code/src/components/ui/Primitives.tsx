import type { ButtonHTMLAttributes, ReactNode } from 'react'
import { AlertCircle, Check, LoaderCircle, X } from 'lucide-react'

export function PageHeader({ eyebrow, title, description, action }: { eyebrow?: string; title: string; description?: string; action?: ReactNode }) {
  return <header className="page-heading"><div>{eyebrow && <div className="eyebrow">{eyebrow}</div>}<h1>{title}</h1>{description && <p>{description}</p>}</div>{action}</header>
}

export function SectionHeader({ title, description, action }: { title: string; description?: string; action?: ReactNode }) {
  return <div className="card-head"><div><h2>{title}</h2>{description && <p>{description}</p>}</div>{action}</div>
}

export function ActionButton({ tone = 'primary', children, className = '', ...props }: ButtonHTMLAttributes<HTMLButtonElement> & { tone?: 'primary' | 'secondary' | 'quiet' }) {
  return <button {...props} className={`button button-${tone} ${className}`.trim()}>{children}</button>
}

export function StatCard({ label, value, detail, icon, tone = 'mint' }: { label: string; value: string; detail?: string; icon?: ReactNode; tone?: string }) {
  return <article className="metric-card"><div className={`metric-icon ${tone}`}>{icon}</div><div className="metric-label">{label}</div><div className="metric-value">{value}</div>{detail && <div className="metric-goal">{detail}</div>}</article>
}

export function ProgressCard({ label, value, target, progress, icon }: { label: string; value: string; target: string; progress: number; icon?: ReactNode }) {
  const safeProgress = Math.min(100, Math.max(0, progress))
  return <article className="progress-card-ui"><div className="progress-card-heading">{icon}<span>{label}</span><b>{safeProgress}%</b></div><strong>{value}</strong><span>{target}</span><div className="progress-track" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={safeProgress} aria-label={`${label} progress`}><span style={{ width: `${safeProgress}%` }}/></div></article>
}

export function EmptyState({ title, children, action }: { title: string; children?: ReactNode; action?: ReactNode }) {
  return <div className="empty-state"><span className="empty-state-icon"><Check size={17}/></span><strong>{title}</strong>{children && <p>{children}</p>}{action}</div>
}

export function LoadingState({ label = 'Loading…' }: { label?: string }) {
  return <div className="state-message" role="status"><LoaderCircle size={17} className="spin"/>{label}</div>
}

export function ErrorState({ title = 'Something went wrong', children }: { title?: string; children: ReactNode }) {
  return <div className="state-message error" role="alert"><AlertCircle size={17}/><span><strong>{title}</strong> {children}</span></div>
}

export function ConfirmationDialog({ title, description, confirmLabel = 'Confirm', onConfirm, onCancel, danger = false }: { title: string; description: string; confirmLabel?: string; onConfirm: () => void; onCancel: () => void; danger?: boolean }) {
  return <div className="modal-backdrop" role="presentation" onMouseDown={event => { if (event.target === event.currentTarget) onCancel() }}><section className="confirm-dialog" role="dialog" aria-modal="true" aria-labelledby="confirmation-title" aria-describedby="confirmation-description"><button className="icon-button confirm-close" type="button" onClick={onCancel} aria-label="Close"><X size={18}/></button><h2 id="confirmation-title">{title}</h2><p id="confirmation-description">{description}</p><div className="modal-actions"><button className="button button-quiet" type="button" onClick={onCancel}>Cancel</button><button className={`button ${danger ? 'button-danger' : 'button-primary'}`} type="button" onClick={onConfirm}>{confirmLabel}</button></div></section></div>
}
