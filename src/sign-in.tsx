// Email-link sign-in, in Frank's login-page design. No password: Supabase
// emails a one-time link to the work address.
import { useState, type FormEvent } from "react";
import { supabase } from "./supabase";

export default function SignIn({ notice }: { notice?: string }) {
  const [email, setEmail] = useState("");
  const [state, setState] = useState<"idle" | "sending" | "sent">("idle");
  const [error, setError] = useState(notice ?? "");

  async function submit(event: FormEvent) {
    event.preventDefault();
    const address = email.trim().toLowerCase();
    if (!address) return;
    setState("sending");
    setError("");
    const { error: failure } = await supabase.auth.signInWithOtp({
      email: address,
      options: { emailRedirectTo: `${window.location.origin}${import.meta.env.BASE_URL}` },
    });
    if (failure) {
      setState("idle");
      setError(failure.message);
    } else setState("sent");
  }

  return (
    <main className="login-page">
      <section className="login-panel">
        <img className="brand" src={`${import.meta.env.BASE_URL}rhino-restores-logo.png`} alt="Rhino Restores" />
        <div className="eyebrow">Rhino Project Management (RPM)</div>
        <h1>Let&apos;s REV up production</h1>
        <p className="login-copy">One place for scope, schedule, field reporting, materials, quality, and closeout.</p>
        {state === "sent" ? (
          <>
            <p className="login-copy"><strong>Check your email.</strong> We sent a sign-in link to {email.trim().toLowerCase()}. Open it on this device to enter RPM.</p>
            <button className="primary wide" type="button" onClick={() => setState("idle")}>Use a different email</button>
          </>
        ) : (
          <form onSubmit={submit}>
            <label className="field-label" htmlFor="rpm-email">Work email</label>
            <input id="rpm-email" className="text-input" type="email" autoComplete="email" required
              value={email} onChange={e => setEmail(e.target.value)} />
            <button className="primary wide" type="submit" disabled={state === "sending"}>
              {state === "sending" ? "Sending link…" : <>Email me a sign-in link <span>→</span></>}
            </button>
          </form>
        )}
        {error && <p className="login-copy" role="alert" style={{ color: "#b42318" }}>{error}</p>}
        <p className="prototype-note"><span className="status-dot" /> Secure Rhino Restores workspace · project changes save automatically</p>
      </section>
      <aside className="login-visual">
        <div className="visual-topline"><span>RPM</span><span>FIELD OPERATIONS</span></div>
        <div className="visual-content">
          <span className="orange-rule" />
          <p className="visual-kicker">Built for the work.</p>
          <h2>From first call,<br />to a clean closeout</h2>
          <div className="visual-features"><span>Scope control</span><span>Field production</span><span>Clean closeout</span></div>
        </div>
      </aside>
    </main>
  );
}
