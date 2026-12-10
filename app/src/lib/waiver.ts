// The public waiver (migration 20261210000000_reavers_app_public_waiver.sql). The text lives in the database, one row per
// version; the database checks every signature again, so these checks are only there to give a quick, friendly answer.

export type WaiverSection = { key: string; heading: string; who: "all" | "adult" | "minor"; initial?: boolean; body: string[] };
export type HealthQuestion = { key: string; text: string };
export type WaiverBody = {
  title: string; minor_title: string; organization: string; warning: string; minor_warning: string;
  sections: WaiverSection[]; medical_questions: HealthQuestion[];
};
/** HACSA's own Liability Waiver, signed in the same step: a link to HACSA's document, a short summary and what the signer ticks. */
export type HacsaBody = {
  title: string; organization: string; document_url: string; policies_url: string; intro: string; summary: string[]; summary_note: string;
  acknowledgement: string; membership_options: { key: HacsaMembership; label: string }[];
};
export type HacsaMembership = "minor" | "participant" | "volunteer" | "contractor";
export type HacsaVersion = { id: string; version: string; effective_on: string; sha256: string; body: HacsaBody };
export type WaiverVersion = { id: string; version: string; effective_on: string; sha256: string; body: WaiverBody; hacsa?: HacsaVersion | null };

export type WaiverRole = "fighter" | "trial" | "spectator" | "volunteer";
export const ROLE_LABEL: Record<WaiverRole, string> = {
  fighter: "Fighter or club member",
  trial: "Trying a practice",
  spectator: "Spectator or guest",
  volunteer: "Volunteer, marshal or crew"
};

export type WaiverForm = {
  role: WaiverRole;
  full_name: string; date_of_birth: string; email: string; phone: string; city: string;
  guardian_name: string; guardian_relationship: string; guardian_email: string; guardian_phone: string; minor_ack_name: string;
  emergency_name: string; emergency_relationship: string; emergency_phone: string;
  health_answers: Record<string, boolean | undefined>; health_notes: string; fitness_confirmed: boolean;
  initials: Record<string, string>; media_consent: boolean | null; agree: boolean;
  signed_name: string; signature_png: string;
  /** Also sign HACSA's waiver; it then needs the membership type (adults), address and postal code. */
  hacsa: boolean; hacsa_membership: HacsaMembership | ""; hacsa_agree: boolean; address: string; postal_code: string;
};

export const emptyForm = (name = "", email = ""): WaiverForm => ({
  role: "fighter", full_name: name, date_of_birth: "", email, phone: "", city: "",
  guardian_name: "", guardian_relationship: "", guardian_email: "", guardian_phone: "", minor_ack_name: "",
  emergency_name: "", emergency_relationship: "", emergency_phone: "",
  health_answers: {}, health_notes: "", fitness_confirmed: false, initials: {}, media_consent: null, agree: false,
  signed_name: "", signature_png: "",
  hacsa: false, hacsa_membership: "", hacsa_agree: false, address: "", postal_code: ""
});

/** A signed copy as the executive (or the signer) reads it back. */
export type WaiverSignature = {
  id: string; version_id: string; waiver_sha256: string; season: number; user_id: string | null; source: "website" | "app"; role: WaiverRole;
  full_name: string; date_of_birth: string; is_minor: boolean; email: string | null; phone: string | null; city: string | null;
  guardian_name: string | null; guardian_relationship: string | null; guardian_email: string | null; guardian_phone: string | null;
  minor_ack_name: string | null; emergency_name: string; emergency_relationship: string | null; emergency_phone: string;
  health_answers: Record<string, boolean>; health_flagged: boolean; health_notes: string | null; initials: Record<string, string>;
  media_consent: boolean; signed_name: string; signature_png?: string;
  address: string | null; postal_code: string | null; hacsa_version_id: string | null; hacsa_sha256: string | null; hacsa_membership: HacsaMembership | null; ip_address: string | null; user_agent: string | null;
  signed_at: string; voided_at: string | null; void_reason: string | null;
};
export type SignResult = {
  ok: true; id: string; receipt: string; signed_at: string; is_minor: boolean; waiver_sha256: string; version: string;
  hacsa_membership?: HacsaMembership | null; hacsa_sha256?: string | null;
};
export const HACSA_LABEL: Record<HacsaMembership, string> = { minor: "Minor (under 18)", participant: "Participant", volunteer: "Volunteer", contractor: "Contractor" };

/** Today in Red Deer, as YYYY-MM-DD. */
export const edmontonToday = (now = new Date()) =>
  new Intl.DateTimeFormat("en-CA", { timeZone: "America/Edmonton", year: "numeric", month: "2-digit", day: "2-digit" }).format(now);

/** Whole years between a date of birth and a day (both YYYY-MM-DD). */
export function ageOn(dob: string, day: string): number | null {
  const a = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dob), b = /^(\d{4})-(\d{2})-(\d{2})$/.exec(day);
  if (!a || !b) return null;
  let age = Number(b[1]) - Number(a[1]);
  if (b[2] + b[3] < a[2] + a[3]) age--;
  return age;
}
/** Alberta's age of majority is 18. Unknown birthdays count as adults until one is entered. */
export const isMinor = (dob: string, day: string) => { const age = ageOn(dob, day); return age !== null && age < 18; };

export const sectionsFor = (body: WaiverBody, minor: boolean) =>
  body.sections.filter(s => s.who === "all" || (s.who === "minor") === minor);
export const initialSections = (body: WaiverBody, minor: boolean) => sectionsFor(body, minor).filter(s => s.initial);

/** "Mary-Jane van Dyk" → "MJVD"; whoever signs (the adult participant or the guardian) initials. */
export const initialsOf = (name: string) =>
  name.split(/[\s-]+/).filter(Boolean).map(w => w[0]).join("").toUpperCase().slice(0, 4);

const norm = (s: string) => s.trim().replace(/\s+/g, " ").toLowerCase();
const EMAIL = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;

/** The first problem with the form, in words for the signer, or null when it can be sent. */
export function problem(form: WaiverForm, body: WaiverBody, today: string): string | null {
  if (norm(form.full_name).length < 2) return "Type the participant's full legal name.";
  const age = ageOn(form.date_of_birth, today);
  if (age === null || form.date_of_birth > today || age > 110) return "Enter the participant's date of birth.";
  const minor = age < 18;
  if (form.email.trim() && !EMAIL.test(form.email.trim())) return "The participant's email address doesn't look right.";
  if (minor) {
    if (!norm(form.guardian_name) || !form.guardian_phone.trim()) return "The participant is under 18: add the parent or guardian's name and phone.";
    if (norm(form.guardian_name) === norm(form.full_name)) return "The parent or guardian must be a different person from the participant.";
    if (form.guardian_email.trim() && !EMAIL.test(form.guardian_email.trim())) return "The parent or guardian's email address doesn't look right.";
  } else if (!form.email.trim() && !form.phone.trim()) return "Add an email or phone number for the participant.";
  if (norm(form.emergency_name).length < 2 || form.emergency_phone.replace(/\D/g, "").length < 7) return "Add an emergency contact name and phone number.";
  if (norm(form.emergency_name) === norm(form.full_name)) return "The emergency contact should be someone other than the participant.";
  if (body.medical_questions.some(q => typeof form.health_answers[q.key] !== "boolean")) return "Answer every health question yes or no.";
  if (body.medical_questions.some(q => form.health_answers[q.key]) && !form.health_notes.trim())
    return "You answered yes to a health question: add a few words about it for the coach and first aider.";
  if (!form.fitness_confirmed) return "Confirm the health and fitness declaration.";
  const missing = initialSections(body, minor).find(s => !/^[A-Za-z][A-Za-z.\- ']{0,4}$/.test((form.initials[s.key] || "").trim()));
  if (missing) return `Initial section "${missing.heading}".`;
  if (form.hacsa) {
    if (minor && age < 5) return "HACSA's waiver covers participants aged 5 and up.";
    if (!minor && !form.hacsa_membership) return "Choose your HACSA membership type.";
    if (!form.address.trim() || !form.postal_code.trim()) return "HACSA's waiver needs your address and postal code.";
    if (!form.hacsa_agree) return "Tick the box to confirm you've read and are signing HACSA's waiver.";
  }
  if (form.media_consent === null) return "Choose yes or no for photos and video.";
  if (!form.agree) return "Tick the box to confirm you've read and agree to the waiver.";
  const signer = minor ? form.guardian_name : form.full_name;
  if (norm(form.signed_name) !== norm(signer)) return minor ? "The parent or guardian signs: type their full name exactly as above." : "To sign, type your full name exactly as above.";
  if (!form.signature_png) return "Draw your signature in the box.";
  return null;
}

/** What goes to public.reavers_waiver_sign(). Answers that don't apply (the guardian part for an adult) are left out. */
export function payload(form: WaiverForm, version: WaiverVersion, today: string, trap = "") {
  const minor = isMinor(form.date_of_birth, today);
  const keys = new Set(initialSections(version.body, minor).map(s => s.key));
  return {
    version_id: version.id, role: form.role, full_name: form.full_name, date_of_birth: form.date_of_birth,
    email: form.email, phone: form.phone, city: form.city,
    ...(minor ? { guardian_name: form.guardian_name, guardian_relationship: form.guardian_relationship, guardian_email: form.guardian_email,
      guardian_phone: form.guardian_phone, minor_ack_name: form.minor_ack_name } : {}),
    emergency_name: form.emergency_name, emergency_relationship: form.emergency_relationship, emergency_phone: form.emergency_phone,
    health_answers: Object.fromEntries(version.body.medical_questions.map(q => [q.key, !!form.health_answers[q.key]])),
    health_notes: form.health_notes, fitness_confirmed: form.fitness_confirmed,
    initials: Object.fromEntries(Object.entries(form.initials).filter(([k]) => keys.has(k)).map(([k, v]) => [k, v.trim().toUpperCase()])),
    media_consent: form.media_consent, agree: form.agree, signed_name: form.signed_name, signature_png: form.signature_png, trap,
    ...(form.hacsa && version.hacsa ? { hacsa: true, hacsa_version_id: version.hacsa.id, hacsa_membership: minor ? "minor" : form.hacsa_membership,
      hacsa_agree: form.hacsa_agree, address: form.address, postal_code: form.postal_code } : {})
  };
}

/** A signed copy counts when it is this season's and not void. */
export const counts = (s: Pick<WaiverSignature, "season" | "voided_at">, season: number) => s.season === season && !s.voided_at;

export const receiptOf = (id: string) => id.replace(/-/g, "").slice(0, 8).toUpperCase();

/** One spreadsheet row per signed copy (no signature image, no health notes unless asked). */
export function csvRows(rows: WaiverSignature[], withHealth: boolean): (string | number | null)[][] {
  return [
    ["Receipt", "Signed (UTC)", "Participant", "Date of birth", "Minor", "Role", "Email", "Phone", "Guardian", "Guardian phone",
      "Emergency contact", "Emergency phone", "Photos/video OK", "HACSA waiver", "Address", "Postal code", "Health flagged", ...(withHealth ? ["Health notes"] : []), "Source", "Void reason"],
    ...rows.map(r => [receiptOf(r.id), r.signed_at, r.full_name, r.date_of_birth, r.is_minor ? "yes" : "no", ROLE_LABEL[r.role] || r.role,
      r.email, r.phone, r.guardian_name, r.guardian_phone, r.emergency_name, r.emergency_phone, r.media_consent ? "yes" : "no",
      r.hacsa_membership ? `signed (${HACSA_LABEL[r.hacsa_membership]})` : "no", r.address, r.postal_code, r.health_flagged ? "yes" : "no", ...(withHealth ? [r.health_notes] : []), r.source, r.void_reason])
  ];
}
