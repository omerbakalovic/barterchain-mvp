"use client";

import { Button } from "@/components/ui/button";

export default function PersonalInviteError() {
  return (
    <main className="min-h-screen bg-[linear-gradient(180deg,#f8f5ee_0%,#f1eadc_100%)] px-4 py-10 text-slate-900">
      <div className="mx-auto max-w-xl space-y-4">
        <h1 className="text-3xl font-black tracking-tight text-slate-950">
          Dein Tauschvorschlag lässt sich gerade nicht laden.
        </h1>
        <p className="text-sm leading-6 text-slate-600">
          Das liegt nicht an dir. Versuch es später noch einmal oder antworte einfach dort, wo du den
          Link bekommen hast.
        </p>
        <Button
          type="button"
          className="rounded-full bg-slate-950 text-white hover:bg-slate-800"
          onClick={() => window.location.reload()}
        >
          Neu laden
        </Button>
      </div>
    </main>
  );
}
