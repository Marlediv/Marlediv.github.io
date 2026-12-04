"use client";

import { useState } from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { contactFormSchema, type ContactFormValues } from "@/lib/contact-schema";
import { siteConfig } from "@/content/site-config";
import { Label, Input, Textarea, FieldError } from "@/components/ui/form-fields";
import { Button } from "@/components/ui/button";

// GitHub Pages liefert nur statische Dateien aus, ein serverseitiger
// Formularversand (`/api/contact`) steht dort nicht zur Verfügung. Das
// Formular öffnet daher das E-Mail-Programm der Nutzerin/des Nutzers mit
// vorausgefüllter Nachricht (mailto:), statt Daten an einen Server zu senden.
function buildDraft(values: ContactFormValues) {
  const subject = `[Portfolio] ${values.subject}`;
  const body = [
    `Name: ${values.name}`,
    `E-Mail: ${values.email}`,
    values.company ? `Unternehmen: ${values.company}` : null,
    "",
    values.message,
  ]
    .filter((line) => line !== null)
    .join("\n");

  return { recipient: siteConfig.email, subject, body };
}

export function ContactForm() {
  const [draft, setDraft] = useState<ReturnType<typeof buildDraft> | null>(null);
  const [draftStatus, setDraftStatus] = useState("");
  const [copyStatus, setCopyStatus] = useState("");

  const {
    register,
    handleSubmit,
    formState: { errors },
  } = useForm<ContactFormValues>({
    resolver: zodResolver(contactFormSchema),
    defaultValues: { name: "", email: "", company: "", subject: "", message: "", website: "" },
  });

  function prepareDraft(values: ContactFormValues, openMailApp: boolean) {
    const nextDraft = buildDraft(values);
    setDraft(nextDraft);
    setCopyStatus("");

    if (!openMailApp) {
      setDraftStatus("Ihr Entwurf steht unten zum Kopieren bereit. Es wurde keine E-Mail verschickt.");
      return;
    }

    const subject = encodeURIComponent(nextDraft.subject);
    const body = encodeURIComponent(nextDraft.body.replace(/\r?\n/g, "\r\n"));
    try {
      window.location.assign(`mailto:${nextDraft.recipient}?subject=${subject}&body=${body}`);
      setDraftStatus("Die Website hat versucht, Ihr E-Mail-Programm zu öffnen. Falls es sich nicht öffnet, kopieren Sie den Entwurf unten. Es wurde keine E-Mail verschickt.");
    } catch {
      setDraftStatus("Das E-Mail-Programm konnte nicht geöffnet werden. Sie können den Entwurf unten kopieren.");
    }
  }

  function resetDraft() {
    setDraft(null);
    setDraftStatus("");
    setCopyStatus("");
  }

  async function copyDraftField(label: string, value: string) {
    setCopyStatus("");
    try {
      await navigator.clipboard.writeText(value);
      setCopyStatus(`${label} kopiert.`);
    } catch {
      setCopyStatus(`${label} konnte nicht automatisch kopiert werden. Bitte markieren und kopieren Sie den Text im Feld.`);
    }
  }

  return (
    <form onSubmit={handleSubmit((values) => prepareDraft(values, true))} onChange={resetDraft} noValidate className="space-y-5">
      {/* Honeypot-Feld: für Menschen unsichtbar, Bots füllen es häufig aus */}
      <div className="hidden" aria-hidden="true">
        <label htmlFor="website">Website</label>
        <input id="website" type="text" tabIndex={-1} autoComplete="off" {...register("website")} />
      </div>

      <div className="grid gap-5 sm:grid-cols-2">
        <div>
          <Label htmlFor="name">Name</Label>
          <Input id="name" autoComplete="name" {...register("name")} aria-invalid={!!errors.name} aria-describedby="name-error" />
          <FieldError id="name-error">{errors.name?.message}</FieldError>
        </div>
        <div>
          <Label htmlFor="email">E-Mail</Label>
          <Input id="email" type="email" autoComplete="email" {...register("email")} aria-invalid={!!errors.email} aria-describedby="email-error" />
          <FieldError id="email-error">{errors.email?.message}</FieldError>
        </div>
      </div>

      <div>
        <Label htmlFor="company">Unternehmen (optional)</Label>
        <Input id="company" autoComplete="organization" {...register("company")} />
      </div>

      <div>
        <Label htmlFor="subject">Betreff</Label>
        <Input id="subject" {...register("subject")} aria-invalid={!!errors.subject} aria-describedby="subject-error" />
        <FieldError id="subject-error">{errors.subject?.message}</FieldError>
      </div>

      <div>
        <Label htmlFor="message">Nachricht</Label>
        <Textarea id="message" {...register("message")} aria-invalid={!!errors.message} aria-describedby="message-error" />
        <FieldError id="message-error">{errors.message?.message}</FieldError>
      </div>

      <div className="flex flex-wrap gap-3">
        <Button type="submit" size="lg" className="w-full sm:w-auto">
          Im E-Mail-Programm öffnen
        </Button>
        <Button type="button" variant="secondary" size="lg" className="w-full sm:w-auto"
          onClick={handleSubmit((values) => prepareDraft(values, false))}>
          Für Webmail vorbereiten
        </Button>
      </div>

      <p role="status" className={draftStatus ? "text-sm text-foreground" : "sr-only"}>{draftStatus}</p>

      {draft && (
        <section aria-labelledby="contact-draft-heading" className="space-y-4 rounded-[var(--radius-md)] border border-border bg-surface/55 p-4 sm:p-6">
          <h2 id="contact-draft-heading" className="font-display text-lg font-semibold text-foreground">E-Mail-Entwurf</h2>
          <p className="text-sm text-muted-foreground">Übernehmen Sie die Felder in eine neue E-Mail. Sie können den Text auch direkt markieren und kopieren.</p>
          {([
            ["recipient", "Empfänger", draft.recipient],
            ["subject", "Betreff", draft.subject],
            ["body", "Nachricht", draft.body],
          ] as const).map(([field, label, value]) => (
            <div key={field}>
              <Label htmlFor={`draft-${field}`}>{label} im Entwurf</Label>
              {field === "body" ? (
                <Textarea id={`draft-${field}`} value={value} readOnly />
              ) : (
                <Input id={`draft-${field}`} value={value} readOnly />
              )}
              <Button type="button" size="sm" variant="secondary" className="mt-2" onClick={() => void copyDraftField(label, value)}>
                {label} kopieren
              </Button>
            </div>
          ))}
          <p role="status" className={copyStatus ? "text-sm text-foreground" : "sr-only"}>{copyStatus}</p>
        </section>
      )}
    </form>
  );
}
