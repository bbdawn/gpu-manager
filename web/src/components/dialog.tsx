import { useRole, VIEW_ONLY } from "./session";
import { useEffect, useRef, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { Button, Icon } from "./primitives";
import s from "./ui.module.css";

type DialogProps = {
  open: boolean;
  title: string;
  submitLabel?: string;
  /** 저장이 거부된 사유. 입력 값은 그대로 두고 폼 아래에 보여준다. */
  error?: string | null;
  onClose: () => void;
  onSubmit: (data: FormData) => void;
  children: ReactNode;
};

/** 등록·수정 폼을 담는 창. 브라우저 기본 <dialog> 와 폼 검증을 쓴다. */
export function Dialog({ open, title, submitLabel = "저장", error, onClose, onSubmit, children }: DialogProps) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const el = ref.current;
    if (open && el && !el.open) el.showModal();
  }, [open]);
  const viewer = useRole() === "viewer";
  const root = document.getElementById("dialog-root");
  if (!open || !root) return null;
  return createPortal(
    <>
      <div className={s.scrim} />
      <dialog ref={ref} className={s.dialog} aria-label={title} onCancel={onClose} onClose={onClose}>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (viewer) return;
            onSubmit(new FormData(e.currentTarget));
          }}
        >
          <div className={s.dialogHead}>
            <h2 className={s.panelTitle}>{title}</h2>
            <button type="button" className={s.dialogClose} aria-label="닫기" onClick={onClose}>
              <Icon name="close" />
            </button>
          </div>
          <div className={s.dialogBody}>
            {children}
            {viewer && <p className={s.note}>{`${VIEW_ONLY}이라 내용을 볼 수만 있고 저장할 수 없습니다.`}</p>}
            {error && (
              <p className={`${s.note} ${s["note-red"]}`} role="alert">
                {error}
              </p>
            )}
          </div>
          <div className={s.dialogFoot}>
            <Button onClick={onClose}>취소</Button>
            {!viewer && (
              <Button variant="primary" submit>
                {submitLabel}
              </Button>
            )}
          </div>
        </form>
      </dialog>
    </>,
    root,
  );
}

/** 폼의 한 항목: 이름표, 입력 요소, 도움말. */
export function FormRow({ label, hint, children }: { label: string; hint?: string; children: ReactNode }) {
  return (
    <label className={s.formRow}>
      <span className={s.formLabel}>{label}</span>
      {children}
      {hint && <span className={s.formHint}>{hint}</span>}
    </label>
  );
}

export const FormCols = ({ children }: { children: ReactNode }) => <div className={s.formCols}>{children}</div>;

type FormListProps = { label: string; hint?: string; addLabel: string; onAdd: () => void; children: ReactNode };

/** 값을 여러 개 넣는 항목: 한 줄에 하나씩 두고 아래 버튼으로 줄을 추가한다. */
export function FormList({ label, hint, addLabel, onAdd, children }: FormListProps) {
  return (
    <fieldset className={s.formList}>
      <legend className={s.formLabel}>{label}</legend>
      {children}
      <button type="button" className={s.formAdd} onClick={onAdd}>
        <Icon name="add" />
        {addLabel}
      </button>
      {hint && <span className={s.formHint}>{hint}</span>}
    </fieldset>
  );
}

type FormListItemProps = { note?: string; removeLabel: string; canRemove: boolean; onRemove: () => void; children: ReactNode };

export function FormListItem({ note, removeLabel, canRemove, onRemove, children }: FormListItemProps) {
  return (
    <div className={s.formListItem}>
      {children}
      {note && <span className={s.formListNote}>{note}</span>}
      <button type="button" className={s.formRemove} aria-label={removeLabel} disabled={!canRemove} onClick={onRemove}>
        <Icon name="close" />
      </button>
    </div>
  );
}
