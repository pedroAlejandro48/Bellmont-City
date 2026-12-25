import { Eye, EyeOff } from "lucide-react";
import { useEffect, useRef, useState, type ComponentProps } from "react";

/** Every box an account password is typed in: an eye at its end shows what's typed, tapped again hides it. */
export function PasswordInput(props: Omit<ComponentProps<"input">, "type" | "className">) {
  const [shown, setShown] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  // Sent off, it's hidden again (browsers also only offer to save a password from a hidden box).
  useEffect(() => {
    const form = input.current?.form;
    if (!form) return;
    const hide = () => setShown(false);
    form.addEventListener("submit", hide);
    return () => form.removeEventListener("submit", hide);
  }, []);
  const toggle = () => {
    const el = input.current, typing = !!el && document.activeElement === el, from = el?.selectionStart ?? null, to = el?.selectionEnd ?? null;
    setShown((v) => !v);
    // The cursor stays where it was (changing the box's kind moves it in some browsers).
    if (typing) requestAnimationFrame(() => el.setSelectionRange(from, to));
  };
  return (
    <div className="pw-field">
      <input {...props} ref={input} className="auth-input" type={shown ? "text" : "password"} autoCapitalize="none" autoCorrect="off" spellCheck={false} />
      <button type="button" className="pw-eye" aria-label={shown ? "Hide password" : "Show password"} aria-pressed={shown} onPointerDown={(e) => e.preventDefault()} onMouseDown={(e) => e.preventDefault()} onClick={toggle}>
        {shown ? <EyeOff size={18} aria-hidden /> : <Eye size={18} aria-hidden />}
      </button>
    </div>
  );
}
