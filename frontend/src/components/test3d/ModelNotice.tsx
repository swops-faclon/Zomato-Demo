"use client";

import type { FloorModelView } from "@/services/dashboard/floorModel";

/**
 * What is going on with the 3D model of the open floor, in one line above the floor: its picture is being read, its
 * model waits for an administrator's check (with what to check, for who may edit the floor), or it could not be read.
 * Nothing is shown for a floor whose model is ready.
 */
export function ModelNotice({ view, floor, onEdit }: { view: FloorModelView; floor: string; onEdit: () => void }) {
  if (view.state === "reading")
    return <p className="t3-model-note" role="status" data-testid="t3-model-note" data-state="reading"><i />Building the 3D model of {floor} from its picture…</p>;
  if (view.state === "failed")
    return (
      <p className="t3-model-note" role="status" data-testid="t3-model-note" data-state="failed">
        The 3D model of {floor} could not be built from its picture{view.mayEdit && view.error ? `: ${view.error}` : "."}
        {view.mayEdit ? <button type="button" className="t3-btn" onClick={onEdit}>Open the editor</button> : null}
      </p>
    );
  if (view.state !== "ready" || !view.waiting) return null;
  if (!view.mayEdit) return view.model ? null : <p className="t3-model-note" role="status" data-testid="t3-model-note" data-state="waiting">The 3D model of {floor} waits for an administrator’s check.</p>;
  const questions = view.report?.questions ?? [];
  return (
    <div className="t3-model-note" role="status" data-testid="t3-model-note" data-state="draft">
      <span>
        {view.model ? "A changed 3D model of this floor is not published yet: only administrators see it, in the editor." : "This 3D model is not published yet: check it, then publish it. Only administrators see it."}
        {questions.length ? <ul>{questions.map((q) => <li key={q}>{q}</li>)}</ul> : null}
      </span>
      <button type="button" className="t3-btn t3-btn-strong" onClick={onEdit}>Check the model</button>
    </div>
  );
}
