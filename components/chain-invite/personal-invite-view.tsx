"use client";

import { useState } from "react";
import { ArrowDown, CheckCircle2, ExternalLink, LoaderCircle, ShieldCheck, XCircle } from "lucide-react";

import { Button } from "@/components/ui/button";
import { type ChainInviteMode, type PersonalChainInvite } from "@/lib/chain-invites";
import { readJsonResponse } from "@/lib/read-json-response";

const steps: Record<ChainInviteMode, string[]> = {
  open: [
    "Du sagst hier zu. Das kostet nichts und verpflichtet dich zu nichts, solange nichts bei dir angekommen ist.",
    "Dein Wunschartikel wird an dich verschickt, mit Sendungsnummer.",
    "Du packst aus und prüfst in Ruhe. Passt etwas nicht, melde dich, dann machen wir es rückgängig.",
    "Erst wenn alles passt, schickst du deinen Artikel an die nächste Person. Die Adresse bekommst du von mir. Du zahlst nur das Porto für dein eigenes Paket.",
  ],
  ring: [
    "Alle sagen auf ihrer eigenen Seite zu. Vorher passiert nichts.",
    "Danach siehst du hier, von wem du bekommst und an wen du schickst.",
    "Versand nur versichert und gleichzeitig: Alle teilen zuerst ihre Sendungsnummern und geben am selben Tag ab. So geht niemand in Vorleistung.",
    "Bei Abholung vor Ort: Übergabe Zug um Zug, wie bei jedem normalen Tausch.",
  ],
};

function getBanner(invite: PersonalChainInvite) {
  if (invite.ownStatus === "declined") {
    return { tone: "neutral", title: "Du hast abgesagt.", text: "Kein Problem, danke für die Rückmeldung!" };
  }

  if (invite.status === "declined") {
    return {
      tone: "neutral",
      title: "Dieser Tausch kommt leider nicht zustande.",
      text: "Jemand hat abgesagt. Du musst nichts weiter tun.",
    };
  }

  if (invite.ownStatus === "pending") {
    return null;
  }

  if (invite.mode === "open") {
    return {
      tone: "success",
      title: "Danke, du bist dabei!",
      text: "Ich melde mich bei dir, um den Versand an dich zu klären. Bitte schick noch nichts ab.",
    };
  }

  if (invite.status === "accepted") {
    return {
      tone: "success",
      title: "Alle sind dabei, der Tausch steht!",
      text: "Unten siehst du, mit wem du den Versand klärst.",
    };
  }

  return {
    tone: "success",
    title: "Danke, du bist dabei!",
    text: `${invite.acceptedCount} von ${invite.participantCount} haben zugesagt. Bitte schick noch nichts ab.`,
  };
}

export function PersonalInviteView({
  initialInvite,
  token,
}: {
  initialInvite: PersonalChainInvite;
  token: string;
}) {
  const [invite, setInvite] = useState(initialInvite);
  const [contact, setContact] = useState("");
  const [busy, setBusy] = useState<"accepted" | "declined" | null>(null);
  const [error, setError] = useState("");

  async function respond(decision: "accepted" | "declined") {
    setBusy(decision);
    setError("");

    try {
      const response = await fetch(`/api/chain-invites/${invite.inviteId}/respond`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ token, decision, contact: contact.trim() || undefined }),
      });
      const payload = await readJsonResponse<{ message?: string; invite?: PersonalChainInvite }>(
        response
      );

      if (response.status === 409) {
        throw new Error("Dieser Vorschlag ist nicht mehr offen. Bitte lade die Seite neu.");
      }

      if (!response.ok || !payload.invite) {
        throw new Error("Antwort konnte nicht gespeichert werden. Bitte versuche es noch einmal.");
      }

      setInvite(payload.invite);
    } catch (cause) {
      setError(
        cause instanceof Error ? cause.message : "Antwort konnte nicht gespeichert werden."
      );
    } finally {
      setBusy(null);
    }
  }

  const isOpen = invite.mode === "open";
  const banner = getBanner(invite);
  const canRespond = invite.ownStatus === "pending" && invite.status === "pending";

  return (
    <main className="min-h-screen bg-[linear-gradient(180deg,#f8f5ee_0%,#f1eadc_100%)] px-4 py-10 text-slate-900">
      <div className="mx-auto max-w-xl space-y-6">
        <header>
          <p className="text-xs font-semibold uppercase tracking-[0.3em] text-amber-700">
            Tauschvorschlag für {invite.label}
          </p>
          <h1 className="mt-3 text-3xl font-black tracking-tight text-slate-950 md:text-4xl">
            {isOpen ? "Du bekommst zuerst. Dann gibst du." : "Du bekommst, was du suchst."}
          </h1>
          {invite.note ? (
            <p className="mt-3 text-sm leading-6 text-slate-600">{invite.note}</p>
          ) : null}
        </header>

        <section className="rounded-[1.5rem] border border-white/80 bg-white/90 p-6 shadow-[0_10px_30px_rgba(91,70,37,0.07)]">
          <p className="text-sm font-semibold text-emerald-700">
            {isOpen ? "Du bekommst zuerst" : "Du bekommst"}
          </p>
          <p className="mt-1 break-words text-xl font-black text-slate-950">{invite.receives}</p>
          <ArrowDown className="my-4 size-5 text-amber-600" aria-hidden />
          <p className="text-sm font-semibold text-slate-600">
            {isOpen ? "Danach gibst du weiter" : "Du gibst"}
          </p>
          <p className="mt-1 break-words text-xl font-black text-slate-950">{invite.gives}</p>
          {invite.listingUrl ? (
            <a
              href={invite.listingUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="mt-4 inline-flex items-center gap-1 text-sm font-semibold text-amber-800 hover:text-amber-900"
            >
              Deine Anzeige <ExternalLink className="size-3.5" />
            </a>
          ) : null}
        </section>

        {banner ? (
          <div
            role="status"
            className={`rounded-2xl border px-5 py-4 ${
              banner.tone === "success"
                ? "border-emerald-200 bg-emerald-50 text-emerald-900"
                : "border-slate-200 bg-white/80 text-slate-800"
            }`}
          >
            <p className="font-bold">{banner.title}</p>
            <p className="mt-1 text-sm leading-6">{banner.text}</p>
          </div>
        ) : null}

        {invite.partners ? (
          <section className="space-y-3 rounded-[1.5rem] border border-emerald-200 bg-white/90 p-6 text-sm leading-6">
            {[
              { heading: "Du bekommst von", partner: invite.partners.receivesFrom },
              { heading: "Du schickst an", partner: invite.partners.givesTo },
            ].map(({ heading, partner }) => (
              <div key={heading}>
                <p className="font-semibold text-slate-600">{heading}</p>
                <p className="font-bold text-slate-950">{partner.label}</p>
                <p className="break-words text-slate-700">
                  {partner.contact ?? "Kein Kontakt hinterlassen, bitte über die Anzeige schreiben."}
                </p>
              </div>
            ))}
          </section>
        ) : null}

        {canRespond ? (
          <section className="space-y-4 rounded-[1.5rem] border border-white/80 bg-white/90 p-6">
            <label className="block">
              <span className="mb-1 block text-sm font-semibold text-slate-700">
                E-Mail oder Telefon (freiwillig)
              </span>
              <input
                value={contact}
                onChange={(event) => setContact(event.target.value)}
                maxLength={200}
                className="h-11 w-full rounded-2xl border border-slate-300 bg-white px-4 text-base text-slate-900 focus:border-amber-500 focus:outline-none focus:ring-2 focus:ring-amber-200"
              />
              <span className="mt-1 block text-xs leading-5 text-slate-600">
                {isOpen
                  ? "Nur ich sehe das. Ohne Angabe schreiben wir einfach über Kleinanzeigen weiter."
                  : "Sehen nur deine beiden Tauschpartner, und erst wenn alle zugesagt haben."}
              </span>
            </label>
            <div className="flex flex-wrap gap-3">
              <Button
                type="button"
                size="lg"
                disabled={busy !== null}
                className="rounded-full bg-emerald-700 text-white hover:bg-emerald-800"
                onClick={() => void respond("accepted")}
              >
                {busy === "accepted" ? (
                  <LoaderCircle className="size-4 animate-spin" />
                ) : (
                  <CheckCircle2 className="size-4" />
                )}
                Ich bin dabei
              </Button>
              <Button
                type="button"
                size="lg"
                variant="outline"
                disabled={busy !== null}
                className="rounded-full border-slate-300 bg-white text-slate-700"
                onClick={() => void respond("declined")}
              >
                {busy === "declined" ? (
                  <LoaderCircle className="size-4 animate-spin" />
                ) : (
                  <XCircle className="size-4" />
                )}
                Nein, danke
              </Button>
            </div>
          </section>
        ) : null}

        {error ? (
          <p role="alert" className="rounded-2xl bg-rose-50 px-4 py-3 text-sm font-medium text-rose-700">
            {error}
          </p>
        ) : null}

        <section className="rounded-[1.5rem] border border-white/80 bg-white/90 p-6">
          <h2 className="flex items-center gap-2 text-base font-bold text-slate-900">
            <ShieldCheck className="size-5 text-emerald-700" /> So läuft es ab
          </h2>
          <ol className="mt-3 list-decimal space-y-2 pl-5 text-sm leading-6 text-slate-700">
            {steps[invite.mode].map((step) => (
              <li key={step}>{step}</li>
            ))}
          </ol>
        </section>

        <footer className="pb-6 text-center text-xs leading-6 text-slate-600">
          Ein privates, nicht-kommerzielles Experiment.
        </footer>
      </div>
    </main>
  );
}
