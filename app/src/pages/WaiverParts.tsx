import { useEffect, useRef, useState } from "react";
import { HACSA_LABEL, ROLE_LABEL, receiptOf, sectionsFor, type WaiverSignature, type WaiverVersion } from "../lib/waiver";

// Pieces shared by the open waiver page (#/waiver) and the executive's Waiver page: the signature box and the signed copy.

const OUT_W = 600, OUT_H = 180;

/** A box to sign in with a finger, pen or mouse. Calls onChange with a PNG data address, or "" when cleared. */
export function SignaturePad({ onChange, label }: { onChange: (png: string) => void; label: string }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const drawing = useRef(false);
  const last = useRef<{ x: number; y: number } | null>(null);
  const [inked, setInked] = useState(false);

  useEffect(() => {
    const c = canvas.current!;
    const size = () => {
      const ratio = Math.min(window.devicePixelRatio || 1, 2);
      const w = c.clientWidth;
      c.width = Math.round(w * ratio);
      c.height = Math.round(w * (OUT_H / OUT_W) * ratio);
      const ctx = c.getContext("2d")!;
      ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
      ctx.lineCap = "round"; ctx.lineJoin = "round"; ctx.strokeStyle = "#111"; ctx.lineWidth = 2.4;
      ctx.fillStyle = "#fff"; ctx.fillRect(0, 0, w, w * (OUT_H / OUT_W));
      setInked(false); onChange("");
    };
    size();
    // A new size would stretch the strokes, so resizing (turning a phone) clears the box.
    let width = c.clientWidth;
    const onResize = () => { if (c.clientWidth !== width) { width = c.clientWidth; size(); } };
    window.addEventListener("resize", onResize);
    return () => window.removeEventListener("resize", onResize);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const point = (e: React.PointerEvent) => {
    const r = canvas.current!.getBoundingClientRect();
    return { x: e.clientX - r.left, y: e.clientY - r.top };
  };
  const exportPng = () => {
    const out = document.createElement("canvas");
    out.width = OUT_W; out.height = OUT_H;
    const ctx = out.getContext("2d")!;
    ctx.fillStyle = "#fff"; ctx.fillRect(0, 0, OUT_W, OUT_H);
    ctx.drawImage(canvas.current!, 0, 0, OUT_W, OUT_H);
    onChange(out.toDataURL("image/png"));
  };
  const clear = () => {
    const c = canvas.current!, ctx = c.getContext("2d")!;
    ctx.save(); ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.fillStyle = "#fff"; ctx.fillRect(0, 0, c.width, c.height); ctx.restore();
    setInked(false); onChange("");
  };

  return (
    <div className="sig-pad">
      <canvas
        ref={canvas}
        role="img"
        aria-label={label}
        onPointerDown={e => { e.currentTarget.setPointerCapture(e.pointerId); drawing.current = true; last.current = point(e); }}
        onPointerMove={e => {
          if (!drawing.current || !last.current) return;
          const p = point(e), ctx = canvas.current!.getContext("2d")!;
          ctx.beginPath(); ctx.moveTo(last.current.x, last.current.y); ctx.lineTo(p.x, p.y); ctx.stroke();
          last.current = p;
          if (!inked) setInked(true);
        }}
        onPointerUp={() => { if (drawing.current && inked) exportPng(); drawing.current = false; last.current = null; }}
        onPointerCancel={() => { drawing.current = false; last.current = null; }}
      />
      <div className="sig-pad-foot">
        <span className="muted small">{inked ? "Signed. Clear it to try again." : "Sign here with your finger, a stylus or the mouse."}</span>
        <button type="button" className="ghost" onClick={clear} disabled={!inked}>Clear</button>
      </div>
    </div>
  );
}

const when = (iso: string) =>
  new Intl.DateTimeFormat("en-CA", { timeZone: "America/Edmonton", dateStyle: "long", timeStyle: "short" }).format(new Date(iso)) + " (Red Deer time)";
const dob = (iso: string) => new Intl.DateTimeFormat("en-CA", { dateStyle: "long", timeZone: "UTC" }).format(new Date(`${iso}T00:00:00Z`));

/**
 * The signed agreement, word for word as it was signed, with the answers, initials and signature. Prints to paper or PDF.
 * `admin` adds the record details (source, IP address, browser) the executive keeps as evidence.
 */
export function SignedCopy({ signature: s, version: v, admin = false }: { signature: WaiverSignature; version: WaiverVersion; admin?: boolean }) {
  const b = v.body;
  return (
    <article className="signed-copy">
      <div className="copy-head">
        <p className="copy-org">{b.organization}</p>
        <h2>{s.is_minor ? b.minor_title : b.title}</h2>
        <p className="copy-meta">Signed copy · Receipt <strong>{receiptOf(s.id)}</strong> · Waiver version {v.version}</p>
        {s.voided_at && <p className="copy-void">VOID since {when(s.voided_at)}: {s.void_reason}</p>}
      </div>
      <p className="copy-warning">{s.is_minor ? b.minor_warning : b.warning}</p>

      <h3>Participant</h3>
      <dl className="facts">
        <dt>Name</dt><dd>{s.full_name}</dd>
        <dt>Date of birth</dt><dd>{dob(s.date_of_birth)}{s.is_minor ? " (under 18 when signed)" : ""}</dd>
        <dt>Taking part as</dt><dd>{ROLE_LABEL[s.role] || s.role}</dd>
        {s.email && <><dt>Email</dt><dd>{s.email}</dd></>}
        {s.phone && <><dt>Phone</dt><dd>{s.phone}</dd></>}
        {s.city && <><dt>Town or city</dt><dd>{s.city}</dd></>}
      </dl>
      {s.is_minor && <>
        <h3>Parent or legal guardian</h3>
        <dl className="facts">
          <dt>Name</dt><dd>{s.guardian_name}{s.guardian_relationship ? ` (${s.guardian_relationship})` : ""}</dd>
          <dt>Phone</dt><dd>{s.guardian_phone}</dd>
          {s.guardian_email && <><dt>Email</dt><dd>{s.guardian_email}</dd></>}
          {s.minor_ack_name && <><dt>Participant's acknowledgement</dt><dd>Typed by the participant: {s.minor_ack_name}</dd></>}
        </dl>
      </>}
      <h3>Emergency contact</h3>
      <dl className="facts">
        <dt>Name</dt><dd>{s.emergency_name}{s.emergency_relationship ? ` (${s.emergency_relationship})` : ""}</dd>
        <dt>Phone</dt><dd>{s.emergency_phone}</dd>
      </dl>

      <h3>Health questions</h3>
      <ol className="copy-health">
        {b.medical_questions.map(q => <li key={q.key}><span>{q.text}</span> <strong className={s.health_answers?.[q.key] ? "yes" : ""}>{s.health_answers?.[q.key] ? "Yes" : "No"}</strong></li>)}
      </ol>
      {s.health_notes && <p><strong>Details:</strong> {s.health_notes}</p>}
      <p>✔ Confirmed the health and fitness declaration.</p>

      <h3>The agreement</h3>
      {sectionsFor(b, s.is_minor).map(sec => (
        <section key={sec.key} className="copy-section">
          <h4>{sec.heading}</h4>
          {sec.body.map((t, i) => <p key={i}>{t}</p>)}
          {sec.initial && <p className="copy-initials">Initialled: <strong>{s.initials?.[sec.key] || "—"}</strong></p>}
          {sec.key === "media" && <p className="copy-initials">Choice: <strong>{s.media_consent ? "Yes, the Club may use photos and video of me (my child)." : "No, please don't feature me (my child)."}</strong></p>}
        </section>
      ))}

      {s.hacsa_membership && (
        <section className="copy-section copy-hacsa">
          <h3>{v.hacsa?.body.title || "HACSA Liability Waiver"}</h3>
          <p>Also signed with this signature: {v.hacsa?.body.organization || "HACSA"}'s Liability Waiver{v.hacsa ? `, version ${v.hacsa.version}` : ""}.</p>
          <dl className="facts">
            <dt>HACSA membership</dt><dd>{HACSA_LABEL[s.hacsa_membership]}</dd>
            <dt>Address</dt><dd>{s.address}, {s.postal_code}</dd>
            {v.hacsa && <><dt>Document</dt><dd className="copy-hash">{v.hacsa.body.document_url}</dd></>}
          </dl>
          {v.hacsa && <p>✔ {v.hacsa.body.acknowledgement}</p>}
        </section>
      )}

      <h3>Signature</h3>
      <div className="copy-sign">
        {s.signature_png ? <img src={s.signature_png} alt={`Signature of ${s.signed_name}`} width={300} height={90} /> : <p className="muted">Signature image not loaded.</p>}
        <p>Typed name: <strong>{s.signed_name}</strong>{s.is_minor ? ", parent or legal guardian" : ""}</p>
        <p>Signed electronically on {when(s.signed_at)}.</p>
        <p className="copy-hash">Waiver text SHA-256: {s.waiver_sha256}{s.hacsa_sha256 ? ` · HACSA record SHA-256: ${s.hacsa_sha256}` : ""}</p>
        {admin && <p className="copy-hash">Signed {s.source === "app" ? "in the app while signed in" : "on the public page"} · IP {s.ip_address || "not recorded"} · {s.user_agent || "browser not recorded"}</p>}
      </div>
    </article>
  );
}

/** Prints only the signed copy (the browser's print dialog also saves it as a PDF). */
export function printCopy() {
  document.body.classList.add("printing-copy");
  const done = () => { document.body.classList.remove("printing-copy"); window.removeEventListener("afterprint", done); };
  window.addEventListener("afterprint", done);
  window.print();
}
