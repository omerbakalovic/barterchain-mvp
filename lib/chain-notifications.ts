import {
  buildPersonalInvitePath,
  deriveChainInviteStatus,
  type ChainInvite,
  type ChainInviteDecision,
} from "@/lib/chain-invites";

const emailPattern = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function isLikelyEmail(value: string | null | undefined): value is string {
  return Boolean(value && emailPattern.test(value.trim()));
}

export type ChainNotification = {
  recipient: string;
  subject: string;
  text: string;
};

/**
 * Build the notifications for a response event. Pure so it can be tested
 * without any mail infrastructure.
 *
 * Recipients are people who have already consented into the loop: the
 * operator (if configured) plus every participant who accepted AND left
 * an email-shaped contact — excluding whoever just responded (they were
 * on the page and already know).
 *
 * Only the operator learns who responded. Participants get their own
 * personal link and no names, because they never see the rest of the chain.
 */
export function buildChainInviteNotifications(input: {
  invite: ChainInvite;
  respondedParticipantId: string;
  decision: ChainInviteDecision;
  baseUrl: string;
  operatorEmail?: string | null;
}): ChainNotification[] {
  const { invite, respondedParticipantId, decision, operatorEmail } = input;

  const baseUrl = input.baseUrl.replace(/\/$/, "");
  const responder = invite.participants.find((p) => p.id === respondedParticipantId);
  const responderLabel = responder?.label ?? "Ein Teilnehmer";
  const complete = deriveChainInviteStatus(invite) === "accepted";
  const acceptedCount = invite.participants.filter((p) => p.status === "accepted").length;
  const progress = `${acceptedCount}/${invite.participants.length}`;

  const notifications = new Map<string, ChainNotification>();

  if (isLikelyEmail(operatorEmail)) {
    const recipient = operatorEmail.trim().toLowerCase();
    const outcome =
      decision === "declined" ? "abgesagt" : complete ? "zugesagt, alle sind dabei" : "zugesagt";

    notifications.set(recipient, {
      recipient,
      subject: `Tausch "${invite.title}": ${responderLabel} hat ${outcome} (${progress})`,
      text: [
        `${responderLabel} hat beim Tausch "${invite.title}" ${outcome}.`,
        `Gibt: ${responder?.gives ?? "?"}`,
        `Sucht: ${responder?.wants ?? "?"}`,
        `Kontakt: ${responder?.contact ?? "keiner hinterlassen"}`,
        "",
        `Übersicht (mit deinem Schlüssel öffnen): ${baseUrl}/admin/chains`,
      ].join("\n"),
    });
  }

  for (const participant of invite.participants) {
    if (
      participant.id === respondedParticipantId ||
      participant.status !== "accepted" ||
      !participant.token ||
      !isLikelyEmail(participant.contact)
    ) {
      continue;
    }

    const recipient = participant.contact.trim().toLowerCase();

    if (notifications.has(recipient)) {
      continue;
    }

    const link = `Deine Seite: ${baseUrl}${buildPersonalInvitePath(invite.id, participant.token)}`;

    if (decision === "declined") {
      notifications.set(recipient, {
        recipient,
        subject: `Tausch "${invite.title}": leider geplatzt`,
        text: ["Jemand hat abgesagt, der Tausch kommt leider nicht zustande.", "", link].join("\n"),
      });
    } else if (complete) {
      notifications.set(recipient, {
        recipient,
        subject: `Tausch "${invite.title}": Alle haben zugesagt!`,
        text: [
          "Alle sind dabei, der Tausch steht.",
          "Auf deiner Seite siehst du jetzt, von wem du bekommst und an wen du schickst.",
          "",
          link,
        ].join("\n"),
      });
    } else {
      notifications.set(recipient, {
        recipient,
        subject: `Tausch "${invite.title}": weitere Zusage (${progress})`,
        text: ["Eine weitere Person hat zugesagt.", "", link].join("\n"),
      });
    }
  }

  return [...notifications.values()];
}

/**
 * Send via Resend's REST API. Degrades to a no-op when RESEND_API_KEY is
 * not configured, and never throws — a failed notification must not break
 * the response that triggered it.
 */
export async function sendChainInviteNotifications(
  input: {
    invite: ChainInvite;
    respondedParticipantId: string;
    decision: ChainInviteDecision;
    baseUrl: string;
  },
  env: NodeJS.ProcessEnv = process.env
): Promise<{ sent: number }> {
  const apiKey = env.RESEND_API_KEY;

  if (!apiKey) {
    return { sent: 0 };
  }

  const notifications = buildChainInviteNotifications({
    ...input,
    operatorEmail: env.CHAIN_NOTIFY_EMAIL ?? null,
  });

  const from = env.CHAIN_EMAIL_FROM || "BarterChain <onboarding@resend.dev>";
  let sent = 0;

  for (const { recipient, subject, text } of notifications) {
    try {
      const response = await fetch("https://api.resend.com/emails", {
        method: "POST",
        headers: {
          Authorization: `Bearer ${apiKey}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          from,
          to: recipient,
          subject,
          text,
        }),
      });

      if (response.ok) {
        sent += 1;
      } else {
        console.error(
          `[barterchain] notification to ${recipient} failed: ${response.status}`
        );
      }
    } catch (error) {
      console.error(`[barterchain] notification to ${recipient} failed`, error);
    }
  }

  return { sent };
}
