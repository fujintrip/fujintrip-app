'use client';
// Revision undo bar — Fujin AI 2.0 (Dec 1, 2026).
// Pinned directly above the plan artefact in the canvas, rendered
// only when a plan exists and more than one version is on the stack.
// Undo restores the snapshot (plan + tier + selected day); Redo
// restores the undone version; Dismiss hides the bar without
// restoring. The stack keeps all versions (max 20); the bar shows
// only the latest. Chat history is append-only — undo never deletes
// a message, it announces itself as a new one.
export default function UndoBar({
  label,
  version,
  total,
  canUndo,
  canRedo,
  busy,
  onUndo,
  onRedo,
  onDismiss,
}: {
  label: string;
  version: number;
  total: number;
  canUndo: boolean;
  canRedo: boolean;
  busy: boolean;
  onUndo: () => void;
  onRedo: () => void;
  onDismiss: () => void;
}) {
  return (
    <div className="f2-undo-bar" data-testid="undo-bar" role="status">
      <span>✓ {label}</span>
      <span className="f2-undo-count">
        Version {version} of {total}
      </span>
      <button type="button" className="ghost" data-testid="undo-button" disabled={!canUndo || busy} onClick={onUndo}>
        ↩ Undo
      </button>
      <button type="button" className="ghost" data-testid="redo-button" disabled={!canRedo || busy} onClick={onRedo}>
        ↪ Redo
      </button>
      <button type="button" className="ghost f2-undo-dismiss" aria-label="Dismiss undo" onClick={onDismiss}>
        ×
      </button>
    </div>
  );
}
