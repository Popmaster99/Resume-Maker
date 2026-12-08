import { useEffect, useRef } from "react";

export default function ConfirmDialog({ open, title, message, confirmLabel, danger, onResolve }) {
  const dialogRef = useRef(null);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (open && !dialog.open) dialog.showModal();
    if (!open && dialog.open) dialog.close();
  }, [open]);

  return (
    <dialog
      className="dialog"
      ref={dialogRef}
      aria-labelledby="confirm-title"
      aria-describedby="confirm-message"
      onCancel={(event) => {
        event.preventDefault();
        onResolve(false);
      }}
      onClose={() => open && onResolve(false)}
    >
      <form
        method="dialog"
        onSubmit={(event) => {
          event.preventDefault();
          onResolve(event.nativeEvent.submitter?.value === "confirm");
        }}
      >
        <h2 id="confirm-title">{title}</h2>
        <p id="confirm-message">{message}</p>
        <div className="dialog__actions">
          <button type="submit" value="cancel" className="btn-outline">
            Cancel
          </button>
          <button type="submit" value="confirm" className={"btn btn--sm" + (danger ? " btn--danger" : "")}>
            {confirmLabel || "Confirm"}
          </button>
        </div>
      </form>
    </dialog>
  );
}
