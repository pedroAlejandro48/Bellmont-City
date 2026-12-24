// A button that asks first: tapped, it turns into "Are you sure?" with No / Yes in its place, and only Yes acts.
// Used for everything that spends money (and anything else that can't be undone). `cant`: greyed at 50% and
// disabled (it can't be afforded now); `className` styles the button as its panel's own buttons.
import { useState, type ReactNode } from "react";

export function Sure({ children, onYes, cant = false, disabled = false, danger = false, className = "phone-btn", yesClass, title }: {
  children: ReactNode; onYes: () => void; cant?: boolean; disabled?: boolean; danger?: boolean; className?: string; yesClass?: string; title?: string;
}) {
  const [sure, setSure] = useState(false);
  if (sure && !cant && !disabled) return <span className="phone-sure sure-ask"><span>Are you sure?</span>
    <span className="sure-row"><button type="button" className="phone-btn ghost" onClick={(e) => { e.stopPropagation(); setSure(false); }}>No</button>
    <button type="button" className={yesClass ?? `phone-btn ${danger ? "danger" : ""}`} onClick={(e) => { e.stopPropagation(); setSure(false); onYes(); }}>Yes</button></span></span>;
  return <button type="button" title={title} className={`${className} ${cant ? "cant" : ""} ${danger && className === "phone-btn" ? "ghost" : ""}`} disabled={cant || disabled} onClick={(e) => { e.stopPropagation(); setSure(true); }}>{children}</button>;
}
