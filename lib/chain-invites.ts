export type ChainInviteDecision = "accepted" | "declined";
export type ChainInviteParticipantStatus = "pending" | ChainInviteDecision;

export type ChainInviteParticipant = {
  id: string;
  label: string;
  gives: string;
  wants: string;
  listingUrl: string | null;
  status: ChainInviteParticipantStatus;
  respondedAt: string | null;
  /** Optional contact shared on accept; revealed only once every participant accepted. */
  contact: string | null;
  /** Secret of the personal link. Invites created before personal links have none. */
  token?: string;
  /** Open chain: this person gets their item before sending their own. */
  receivesFirst?: boolean;
};

/**
 * ring: a closed loop, everyone ships at the same time.
 * open: one step of an open chain, a single person who receives first and sends on afterwards.
 */
export type ChainInviteMode = "ring" | "open";

export type ChainInvite = {
  id: string;
  title: string;
  note: string | null;
  participants: ChainInviteParticipant[];
  createdAt: string;
  updatedAt: string;
};

export type ChainInviteStatus = "pending" | "accepted" | "declined";

export function deriveChainInviteStatus(invite: ChainInvite): ChainInviteStatus {
  if (invite.participants.some((participant) => participant.status === "declined")) {
    return "declined";
  }

  if (
    invite.participants.length > 0 &&
    invite.participants.every((participant) => participant.status === "accepted")
  ) {
    return "accepted";
  }

  return "pending";
}

export function getChainInviteMode(invite: ChainInvite): ChainInviteMode {
  return invite.participants.length > 0 &&
    invite.participants.every((participant) => participant.receivesFirst)
    ? "open"
    : "ring";
}

export function buildPersonalInvitePath(inviteId: string, token: string) {
  return `/chain/${inviteId}/${token}`;
}

function normalizeWhitespace(value: string) {
  return value.trim().replace(/\s+/g, " ");
}

function isValidHttpUrl(value: string) {
  try {
    const parsed = new URL(value);
    return parsed.protocol === "http:" || parsed.protocol === "https:";
  } catch {
    return false;
  }
}

export type ChainInviteValidationResult =
  | { success: true; data: ChainInvite }
  | { success: false; errors: string[] };

export function createChainInviteId() {
  return globalThis.crypto.randomUUID().replace(/-/g, "").slice(0, 12);
}

function createParticipantToken() {
  return globalThis.crypto.randomUUID().replace(/-/g, "");
}

export function validateChainInviteInput(
  payload: Record<string, unknown>
): ChainInviteValidationResult {
  const errors: string[] = [];
  const title = normalizeWhitespace(`${payload.title ?? ""}`);
  const noteRaw = `${payload.note ?? ""}`.trim();
  const participantsRaw = Array.isArray(payload.participants) ? payload.participants : null;
  const isOpen = payload.mode === "open";

  if (title.length < 3) {
    errors.push("Title must be at least 3 characters.");
  }

  if (isOpen && participantsRaw?.length !== 1) {
    errors.push("An open-chain step has exactly 1 participant.");
  }

  if (!isOpen && (!participantsRaw || participantsRaw.length < 2)) {
    errors.push("A ring needs at least 2 participants.");
  }

  const participants: ChainInviteParticipant[] = [];

  if (participantsRaw) {
    participantsRaw.forEach((entry, index) => {
      const record = (entry ?? {}) as Record<string, unknown>;
      const label = normalizeWhitespace(`${record.label ?? ""}`);
      const gives = normalizeWhitespace(`${record.gives ?? ""}`);
      const wants = normalizeWhitespace(`${record.wants ?? ""}`);
      const listingUrl = normalizeWhitespace(`${record.listingUrl ?? ""}`);

      if (label.length < 2) {
        errors.push(`Participant ${index + 1}: label is required.`);
      }

      if (gives.length < 2) {
        errors.push(`Participant ${index + 1}: gives is required.`);
      }

      if (wants.length < 2) {
        errors.push(`Participant ${index + 1}: wants is required.`);
      }

      if (listingUrl && !isValidHttpUrl(listingUrl)) {
        errors.push(`Participant ${index + 1}: listing URL must be a valid http(s) URL.`);
      }

      participants.push({
        id: `p${index + 1}`,
        label,
        gives,
        wants,
        listingUrl: listingUrl || null,
        status: "pending",
        respondedAt: null,
        contact: null,
        token: createParticipantToken(),
        receivesFirst: isOpen,
      });
    });
  }

  if (errors.length > 0) {
    return { success: false, errors };
  }

  const now = new Date().toISOString();

  return {
    success: true,
    data: {
      id: createChainInviteId(),
      title,
      note: noteRaw || null,
      participants,
      createdAt: now,
      updatedAt: now,
    },
  };
}

export type ChainInviteResponseResult =
  | { success: true; invite: ChainInvite }
  | { success: false; message: string };

export function applyChainInviteResponse(input: {
  invite: ChainInvite;
  participantId: string;
  decision: ChainInviteDecision;
  contact?: string;
}): ChainInviteResponseResult {
  const status = deriveChainInviteStatus(input.invite);

  if (status === "declined") {
    return { success: false, message: "This chain has already been declined." };
  }

  if (status === "accepted") {
    return { success: false, message: "This chain has already been fully accepted." };
  }

  const participant = input.invite.participants.find(
    (entry) => entry.id === input.participantId
  );

  if (!participant) {
    return { success: false, message: "Unknown participant." };
  }

  if (participant.status !== "pending") {
    return { success: false, message: "This participant has already responded." };
  }

  const now = new Date().toISOString();
  const contact = input.contact ? normalizeWhitespace(input.contact).slice(0, 200) : null;

  const participants = input.invite.participants.map((entry) =>
    entry.id === input.participantId
      ? {
          ...entry,
          status: input.decision,
          respondedAt: now,
          contact: input.decision === "accepted" ? contact : null,
        }
      : entry
  );

  return {
    success: true,
    invite: {
      ...input.invite,
      participants,
      updatedAt: now,
    },
  };
}

export function findParticipantByToken(invite: ChainInvite, token: string) {
  if (!token) {
    return null;
  }

  return invite.participants.find((participant) => participant.token === token) ?? null;
}

export type PersonalChainInvite = {
  inviteId: string;
  mode: ChainInviteMode;
  status: ChainInviteStatus;
  title: string;
  note: string | null;
  label: string;
  gives: string;
  receives: string;
  listingUrl: string | null;
  ownStatus: ChainInviteParticipantStatus;
  acceptedCount: number;
  participantCount: number;
  /** Null until every participant accepted, and always null for an open-chain step. */
  partners: {
    receivesFrom: { label: string; contact: string | null };
    givesTo: { label: string; contact: string | null };
  } | null;
};

/**
 * What one participant may see: their own trade, never the rest of the chain.
 * Contacts are consent-gated: they only leave the server once every participant
 * has accepted, and then only those of the two people this participant deals with.
 */
export function buildPersonalChainInvite(
  invite: ChainInvite,
  token: string
): PersonalChainInvite | null {
  const own = findParticipantByToken(invite, token);

  if (!own) {
    return null;
  }

  const count = invite.participants.length;
  const index = invite.participants.indexOf(own);
  const receivesFrom = invite.participants[(index - 1 + count) % count];
  const givesTo = invite.participants[(index + 1) % count];
  const mode = getChainInviteMode(invite);
  const status = deriveChainInviteStatus(invite);

  return {
    inviteId: invite.id,
    mode,
    status,
    title: invite.title,
    note: invite.note,
    label: own.label,
    gives: own.gives,
    receives: mode === "open" ? own.wants : receivesFrom.gives,
    listingUrl: own.listingUrl,
    ownStatus: own.status,
    acceptedCount: invite.participants.filter((entry) => entry.status === "accepted").length,
    participantCount: count,
    partners:
      mode === "ring" && status === "accepted"
        ? {
            receivesFrom: { label: receivesFrom.label, contact: receivesFrom.contact },
            givesTo: { label: givesTo.label, contact: givesTo.contact },
          }
        : null,
  };
}
