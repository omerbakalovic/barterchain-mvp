import type { Metadata } from "next";
import { notFound } from "next/navigation";

import { PersonalInviteView } from "@/components/chain-invite/personal-invite-view";
import { findChainInviteById } from "@/lib/chain-invite-store";
import { buildPersonalChainInvite } from "@/lib/chain-invites";

export const metadata: Metadata = {
  title: "Dein Tauschvorschlag | BarterChain",
  description: "Ein persönlicher Tauschvorschlag: was du bekommst, was du gibst und wie es abläuft.",
  robots: {
    index: false,
    follow: false,
  },
};

export default async function PersonalInvitePage({
  params,
}: {
  params: Promise<{ id: string; token: string }>;
}) {
  const { id, token } = await params;
  const invite = await findChainInviteById(id);
  const personal = invite ? buildPersonalChainInvite(invite, token) : null;

  if (!personal) {
    notFound();
  }

  return <PersonalInviteView initialInvite={personal} token={token} />;
}
