import { getRole, VIEW_ONLY } from "./session";
import { Select } from "./select";
import { useRef, useState, useSyncExternalStore, type ReactNode } from "react";
import { Dialog, FormRow } from "./dialog";
import s from "./ui.module.css";

// ---- 알림 줄(토스트): 작업을 접수했거나 끝냈을 때 화면 아래에 잠깐 보여준다.
let toasts: { id: number; text: string }[] = [];
let seq = 0;
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((l) => l());

export function toast(text: string) {
  const id = ++seq;
  toasts = [...toasts, { id, text }];
  emit();
  setTimeout(() => {
    toasts = toasts.filter((t) => t.id !== id);
    emit();
  }, 5000);
}

export function Toasts() {
  const list = useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    () => toasts,
  );
  return (
    <div className={s.toasts} role="status" aria-live="polite">
      {list.map((t) => (
        <div key={t.id} className={s.toast}>
          {t.text}
        </div>
      ))}
    </div>
  );
}

export type FieldSpec = {
  name: string;
  label: string;
  type?: "text" | "number" | "select";
  options?: string[];
  defaultValue?: string;
  placeholder?: string;
  hint?: string;
  optional?: boolean;
};

export type Ask = {
  title: string;
  /** 실행될 내용. 확인 창 본문에 그대로 보여준다. */
  body?: ReactNode;
  fields?: FieldSpec[];
  submitLabel?: string;
  /** 거부할 때는 사유를 돌려준다. 그러면 창을 닫지 않고 사유를 보여준다. */
  onConfirm: (values: Record<string, string>) => string | null | void;
  /** 되돌릴 수 없는 작업에 준다. 이 글자를 그대로 입력해야 실행된다. */
  confirmText?: string;
  /** 끝난 뒤 알림 줄에 보여줄 말. */
  done?: string;
};

/**
 * 확인 창과 입력 창을 한 가지 방식으로 띄운다.
 * const [dialog, ask] = useAction(); 로 받아 dialog 를 화면에 두고, 버튼에서 ask({...}) 를 부른다.
 */
export function useAction(): [ReactNode, (a: Ask) => void] {
  const [open, setOpen] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const current = useRef<Ask | null>(null);
  const a = current.current;
  const node = a && (
    <Dialog
      key={a.title}
      open={open}
      title={a.title}
      submitLabel={a.submitLabel ?? "확인"}
      error={error}
      onClose={() => setOpen(false)}
      onSubmit={(data) => {
        const values = Object.fromEntries([...data.entries()].map(([k, v]) => [k, String(v).trim()]));
        if (a.confirmText && values.__confirm !== a.confirmText) return setError(`확인을 위해 "${a.confirmText}"을(를) 정확히 입력해 주세요.`);
        const rejected = a.onConfirm(values);
        if (rejected) return setError(rejected);
        setOpen(false);
        if (a.done) toast(a.done);
      }}
    >
      {a.body}
      {a.confirmText && (
        <FormRow label={`되돌릴 수 없는 작업입니다. 확인을 위해 "${a.confirmText}"을(를) 입력해 주세요.`}>
          <input name="__confirm" autoComplete="off" placeholder={a.confirmText} autoFocus />
        </FormRow>
      )}
      {a.fields?.map((f, i) => (
        <FormRow key={f.name} label={f.label} hint={f.hint}>
          {f.type === "select" ? (
            <Select block name={f.name} label={f.label} defaultValue={f.defaultValue} options={f.options ?? []} autoFocus={i === 0} />
          ) : (
            <input name={f.name} type={f.type ?? "text"} defaultValue={f.defaultValue} placeholder={f.placeholder} required={!f.optional} autoFocus={i === 0} />
          )}
        </FormRow>
      ))}
    </Dialog>
  );
  return [
    node,
    (next) => {
      // 조회 전용 역할은 확인 창을 띄우지 않고 이유만 알린다.
      if (getRole() === "viewer") return toast(`${VIEW_ONLY}이라 "${next.title}"을(를) 실행할 수 없습니다.`);
      current.current = next;
      setError(null);
      setOpen(true);
    },
  ];
}

/** 확인 창 본문에 쓰는 "실행 내용" 목록. */
export function Plan({ items }: { items: ReactNode[] }) {
  return (
    <ol className={s.plan}>
      {items.map((it, i) => (
        <li key={i}>{it}</li>
      ))}
    </ol>
  );
}

/** 글자를 파일로 내려받게 한다. 내보내기 버튼이 쓴다. */
export function download(filename: string, text: string) {
  const url = URL.createObjectURL(new Blob([text], { type: "text/plain;charset=utf-8" }));
  const a = Object.assign(document.createElement("a"), { href: url, download: filename });
  a.click();
  URL.revokeObjectURL(url);
  toast(`${filename} 파일을 내려받았습니다.`);
}
