"use client";

import { Suspense, useCallback, useEffect, useState } from "react";
import { useSearchParams } from "next/navigation";
import { CheckCircle2, Copy, LoaderCircle, Plus, Trash2 } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import {
  buildPersonalInvitePath,
  getChainInviteMode,
  type ChainInvite,
  type ChainInviteMode,
  type ChainInviteStatus,
} from "@/lib/chain-invites";
import { readJsonResponse } from "@/lib/read-json-response";

type InviteWithStatus = ChainInvite & { status: ChainInviteStatus };

type ParticipantDraft = {
  label: string;
  gives: string;
  wants: string;
  listingUrl: string;
};

const emptyParticipant: ParticipantDraft = { label: "", gives: "", wants: "", listingUrl: "" };

function emptyDrafts(mode: ChainInviteMode): ParticipantDraft[] {
  return Array.from({ length: mode === "open" ? 1 : 3 }, () => ({ ...emptyParticipant }));
}

const statusLabels: Record<string, string> = {
  pending: "offen",
  accepted: "komplett",
  declined: "geplatzt",
};

const participantStatusLabels: Record<string, string> = {
  pending: "offen",
  accepted: "dabei",
  declined: "abgesagt",
};

function AdminChainsContent() {
  const searchParams = useSearchParams();
  const accessKey = searchParams.get("key") ?? "";

  const [title, setTitle] = useState("");
  const [note, setNote] = useState("");
  const [mode, setMode] = useState<ChainInviteMode>("open");
  const [participants, setParticipants] = useState<ParticipantDraft[]>(() => emptyDrafts("open"));
  const [creating, setCreating] = useState(false);
  const [message, setMessage] = useState("");
  const [messageTone, setMessageTone] = useState<"success" | "error">("success");
  const [createdLinks, setCreatedLinks] = useState<Array<{ label: string; path: string }>>([]);
  const [invites, setInvites] = useState<InviteWithStatus[]>([]);
  const [loadError, setLoadError] = useState("");
  const [copied, setCopied] = useState("");

  const loadInvites = useCallback(async () => {
    try {
      const query = accessKey ? `?key=${encodeURIComponent(accessKey)}` : "";
      const response = await fetch(`/api/chain-invites${query}`);
      const payload = await readJsonResponse<{
        invites?: InviteWithStatus[];
        message?: string;
      }>(response);
      if (response.ok && payload.invites) {
        setInvites(payload.invites);
        setLoadError("");
      } else if (response.status !== 404) {
        // 404 only means the access key is missing or wrong.
        setLoadError(payload.message || "Could not load chains.");
      }
    } catch {
      setLoadError("Could not load chains.");
    }
  }, [accessKey]);

  useEffect(() => {
    void loadInvites();
  }, [loadInvites]);

  function updateParticipant(index: number, patch: Partial<ParticipantDraft>) {
    setParticipants((current) =>
      current.map((entry, i) => (i === index ? { ...entry, ...patch } : entry))
    );
  }

  async function handleCreate() {
    setCreating(true);
    setMessage("");
    setCreatedLinks([]);

    try {
      const response = await fetch("/api/chain-invites", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          key: accessKey,
          mode,
          title,
          note,
          participants,
        }),
      });
      const payload = await readJsonResponse<{
        message?: string;
        links?: Array<{ label: string; path: string }>;
        errors?: string[];
      }>(response);

      if (!response.ok || !payload.links) {
        throw new Error(payload.errors?.[0] || payload.message || "Could not create chain.");
      }

      setCreatedLinks(payload.links);
      setMessageTone("success");
      setMessage("Created. Each link belongs to one person, so send it only to them.");
      setTitle("");
      setNote("");
      setParticipants(emptyDrafts(mode));
      void loadInvites();
    } catch (error) {
      setMessageTone("error");
      setMessage(error instanceof Error ? error.message : "Could not create chain.");
    } finally {
      setCreating(false);
    }
  }

  function changeMode(next: ChainInviteMode) {
    if (next !== mode) {
      setMode(next);
      setParticipants(emptyDrafts(next));
    }
  }

  async function copyPersonalLink(path: string) {
    try {
      await navigator.clipboard.writeText(`${window.location.origin}${path}`);
      setCopied(path);
      window.setTimeout(() => setCopied(""), 2000);
    } catch {
      // clipboard unavailable; user can copy manually
    }
  }

  function copyButton(path: string) {
    return (
      <Button
        type="button"
        size="sm"
        variant="outline"
        className="rounded-full border-slate-300 bg-white text-slate-700"
        onClick={() => void copyPersonalLink(path)}
      >
        <Copy className="size-4" /> {copied === path ? "Copied!" : "Copy personal link"}
      </Button>
    );
  }

  const inputClass =
    "h-11 w-full rounded-2xl border border-slate-200 bg-white px-4 text-sm text-slate-900 focus:border-amber-400 focus:outline-none";

  return (
    <main className="min-h-screen bg-[linear-gradient(180deg,#f8f5ee_0%,#f1eadc_100%)] px-6 py-10 text-slate-900 md:px-10">
      <div className="mx-auto max-w-5xl space-y-8">
        <div>
          <p className="text-xs font-semibold uppercase tracking-[0.3em] text-amber-700">
            Internal dashboard
          </p>
          <h1 className="mt-3 text-4xl font-black tracking-tight text-slate-950">
            Chain invites
          </h1>
          <p className="mt-3 max-w-3xl text-sm leading-7 text-slate-600">
            Every participant gets a personal link that shows only their own trade. An open-chain
            step is one person who receives first and sends on afterwards. A ring is a closed loop
            where everyone confirms before anyone ships.
          </p>
        </div>

        <Card className="rounded-[1.75rem] border-white/80 bg-white/90 py-0">
          <CardHeader className="p-6 pb-3">
            <CardTitle className="text-2xl font-black text-slate-950">New chain</CardTitle>
            <CardDescription className="text-sm leading-6 text-slate-600">
              {mode === "open"
                ? "One person per step. Create the next step once this person has their item."
                : "Loop order matters: participant 1 gives to participant 2, and the last one gives back to participant 1."}
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4 p-6 pt-0">
            <div className="flex flex-wrap gap-2">
              {(["open", "ring"] as const).map((option) => (
                <Button
                  key={option}
                  type="button"
                  size="sm"
                  variant={mode === option ? "default" : "outline"}
                  aria-pressed={mode === option}
                  className="rounded-full"
                  onClick={() => changeMode(option)}
                >
                  {option === "open" ? "Open-chain step" : "Ring"}
                </Button>
              ))}
            </div>

            <div className="grid gap-4 md:grid-cols-2">
              <label className="block">
                <span className="mb-2 block text-sm font-semibold text-slate-700">
                  Title (for you and in emails)
                </span>
                <input
                  value={title}
                  onChange={(event) => setTitle(event.target.value)}
                  placeholder="LEGO-Kette, Schritt 1"
                  className={inputClass}
                />
              </label>
              <label className="block">
                <span className="mb-2 block text-sm font-semibold text-slate-700">
                  Note shown on the page (optional)
                </span>
                <input
                  value={note}
                  onChange={(event) => setNote(event.target.value)}
                  placeholder="Gefunden über deine Kleinanzeige"
                  className={inputClass}
                />
              </label>
            </div>

            {participants.map((participant, index) => (
              <div
                key={index}
                className="rounded-2xl border border-slate-200 bg-slate-50/60 p-4"
              >
                <div className="flex items-center justify-between">
                  <p className="text-sm font-bold uppercase tracking-[0.18em] text-slate-700">
                    Participant {index + 1}
                  </p>
                  {mode === "ring" && participants.length > 2 ? (
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      className="rounded-full border-slate-300 bg-white text-slate-600"
                      onClick={() =>
                        setParticipants((current) => current.filter((_, i) => i !== index))
                      }
                    >
                      <Trash2 className="size-4" />
                    </Button>
                  ) : null}
                </div>
                <div className="mt-3 grid gap-3 md:grid-cols-2">
                  <input
                    value={participant.label}
                    onChange={(event) => updateParticipant(index, { label: event.target.value })}
                    placeholder="Name, shown to them (z.B. Mara)"
                    className={inputClass}
                  />
                  <input
                    value={participant.listingUrl}
                    onChange={(event) =>
                      updateParticipant(index, { listingUrl: event.target.value })
                    }
                    placeholder="Link zur Anzeige (optional)"
                    className={inputClass}
                  />
                  <input
                    value={participant.gives}
                    onChange={(event) => updateParticipant(index, { gives: event.target.value })}
                    placeholder="Gibt (z.B. LEGO Ninjago Figuren)"
                    className={inputClass}
                  />
                  <input
                    value={participant.wants}
                    onChange={(event) => updateParticipant(index, { wants: event.target.value })}
                    placeholder={mode === "open" ? "Bekommt zuerst (z.B. LEGO Star Wars 75345)" : "Sucht (z.B. LEGO Star Wars 75345)"}
                    className={inputClass}
                  />
                </div>
              </div>
            ))}

            <div className="flex flex-wrap gap-3">
              {mode === "ring" ? (
                <Button
                  type="button"
                  variant="outline"
                  className="rounded-full border-slate-300 bg-white text-slate-700"
                  onClick={() =>
                    setParticipants((current) => [...current, { ...emptyParticipant }])
                  }
                >
                  <Plus className="size-4" /> Add participant
                </Button>
              ) : null}
              <Button
                type="button"
                disabled={creating}
                className="rounded-full bg-slate-950 text-white hover:bg-slate-800"
                onClick={() => void handleCreate()}
              >
                {creating ? <LoaderCircle className="size-4 animate-spin" /> : <CheckCircle2 className="size-4" />}
                {mode === "open" ? "Create step" : "Create ring"}
              </Button>
            </div>

            {message ? (
              <p
                className={`rounded-2xl px-4 py-3 text-sm font-medium ${
                  messageTone === "success"
                    ? "bg-emerald-50 text-emerald-800"
                    : "bg-rose-50 text-rose-700"
                }`}
              >
                {message}
              </p>
            ) : null}

            {createdLinks.map((link) => (
              <div
                key={link.path}
                className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-emerald-200 bg-emerald-50 px-4 py-3"
              >
                <span className="font-semibold text-emerald-900">{link.label}</span>
                {copyButton(link.path)}
              </div>
            ))}
          </CardContent>
        </Card>

        <Card className="rounded-[1.75rem] border-white/80 bg-white/90 py-0">
          <CardHeader className="p-6 pb-3">
            <CardTitle className="text-2xl font-black text-slate-950">Existing chains</CardTitle>
            <CardDescription className="text-sm leading-6 text-slate-600">
              Newest first. Statuses update as participants respond.
            </CardDescription>
          </CardHeader>
          <CardContent className="p-6 pt-0">
            {loadError ? (
              <p className="mb-3 rounded-2xl bg-rose-50 px-4 py-3 text-sm font-medium text-rose-700">
                {loadError}
              </p>
            ) : null}
            {invites.length === 0 ? (
              loadError ? null : (
                <p className="text-sm leading-6 text-slate-500">No chain invites yet.</p>
              )
            ) : (
              <div className="space-y-3">
                {invites.map((invite) => {
                  const acceptedCount = invite.participants.filter(
                    (p) => p.status === "accepted"
                  ).length;

                  return (
                    <div
                      key={invite.id}
                      className="rounded-2xl border border-slate-200 bg-white px-4 py-3"
                    >
                      <p className="font-bold text-slate-900">{invite.title}</p>
                      <p className="mt-0.5 text-xs text-slate-600">
                        {getChainInviteMode(invite) === "open" ? "Open-chain step" : "Ring"} ·{" "}
                        {acceptedCount}/{invite.participants.length} Zusagen ·{" "}
                        {statusLabels[invite.status] ?? invite.status}
                      </p>
                      <ul className="mt-3 divide-y divide-slate-100">
                        {invite.participants.map((participant) => (
                          <li
                            key={participant.id}
                            className="flex flex-wrap items-center justify-between gap-3 py-2 text-sm"
                          >
                            <div className="min-w-0">
                              <p className="font-semibold text-slate-900">
                                {participant.label} ·{" "}
                                {participantStatusLabels[participant.status]}
                              </p>
                              <p className="break-words text-slate-600">
                                {participant.gives} → {participant.wants}
                              </p>
                              {participant.contact ? (
                                <p className="break-words text-slate-900">{participant.contact}</p>
                              ) : null}
                            </div>
                            {participant.token ? (
                              copyButton(buildPersonalInvitePath(invite.id, participant.token))
                            ) : (
                              <span className="text-xs text-slate-500">
                                Created before personal links
                              </span>
                            )}
                          </li>
                        ))}
                      </ul>
                    </div>
                  );
                })}
              </div>
            )}
          </CardContent>
        </Card>
      </div>
    </main>
  );
}

export default function AdminChainsPage() {
  return (
    <Suspense fallback={null}>
      <AdminChainsContent />
    </Suspense>
  );
}
