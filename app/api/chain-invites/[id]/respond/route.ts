import { NextResponse } from "next/server";

import {
  applyChainInviteResponse,
  buildPersonalChainInvite,
  deriveChainInviteStatus,
  findParticipantByToken,
  getChainInviteMode,
  type ChainInviteDecision,
} from "@/lib/chain-invites";
import {
  ChainInviteStorageError,
  findChainInviteById,
  updateStoredChainInvite,
} from "@/lib/chain-invite-store";
import { sendChainInviteNotifications } from "@/lib/chain-notifications";

function resolveDecision(value: unknown): ChainInviteDecision | null {
  if (value === "accepted" || value === "accept") return "accepted";
  if (value === "declined" || value === "decline") return "declined";
  return null;
}

type RespondContext = { params: Promise<{ id: string }> };

export async function POST(request: Request, context: RespondContext) {
  try {
    return await respond(request, context);
  } catch (error) {
    if (!(error instanceof ChainInviteStorageError)) {
      throw error;
    }

    // Participants see this route, so the cause stays in the server log.
    return NextResponse.json(
      { message: "Deine Antwort konnte nicht gespeichert werden." },
      { status: 503 }
    );
  }
}

async function respond(request: Request, context: RespondContext) {
  const { id } = await context.params;
  const invite = await findChainInviteById(id);

  if (!invite) {
    return NextResponse.json({ message: "Chain not found." }, { status: 404 });
  }

  let payload: Record<string, unknown>;

  try {
    payload = (await request.json()) as Record<string, unknown>;
  } catch {
    return NextResponse.json(
      { message: "Please send a valid JSON payload." },
      { status: 400 }
    );
  }

  const token = `${payload.token ?? ""}`.trim();
  const decision = resolveDecision(payload.decision);
  const contact =
    typeof payload.contact === "string" && payload.contact.trim()
      ? payload.contact
      : undefined;

  if (!token) {
    return NextResponse.json({ message: "token is required." }, { status: 400 });
  }

  if (!decision) {
    return NextResponse.json(
      { message: "decision must be 'accepted' or 'declined'." },
      { status: 400 }
    );
  }

  const participant = findParticipantByToken(invite, token);

  if (!participant) {
    return NextResponse.json({ message: "Chain not found." }, { status: 404 });
  }

  const result = applyChainInviteResponse({
    invite,
    participantId: participant.id,
    decision,
    contact,
  });

  if (!result.success) {
    return NextResponse.json({ message: result.message }, { status: 409 });
  }

  const updated = await updateStoredChainInvite(result.invite);

  if (!updated) {
    return NextResponse.json(
      { message: "Chain invite could not be updated." },
      { status: 500 }
    );
  }

  await sendChainInviteNotifications({
    invite: updated,
    respondedParticipantId: participant.id,
    decision,
    baseUrl: new URL(request.url).origin,
  });

  const ringComplete =
    getChainInviteMode(updated) === "ring" && deriveChainInviteStatus(updated) === "accepted";

  return NextResponse.json({
    message:
      ringComplete
        ? "Alle Teilnehmer haben zugesagt."
        : decision === "accepted"
          ? "Zusage gespeichert."
          : "Absage gespeichert.",
    invite: buildPersonalChainInvite(updated, token),
  });
}
