import test from "node:test";
import assert from "node:assert/strict";

import {
  applyChainInviteResponse,
  buildPersonalChainInvite,
  deriveChainInviteStatus,
  findParticipantByToken,
  getChainInviteMode,
  validateChainInviteInput,
  type ChainInvite,
} from "@/lib/chain-invites";

function buildValidPayload() {
  return {
    title: "Apple-Kaskade",
    note: "Testkette",
    participants: [
      { label: "Sulz (Essen)", gives: "iPhone 17 Pro Max", wants: "iPhone 16 Pro Max", listingUrl: "https://example.com/a" },
      { label: "Amelie (Schwerin)", gives: "iPhone 17 Pro", wants: "iPhone 17 Pro Max", listingUrl: "https://example.com/b" },
      { label: "Langwedel", gives: "iPhone 16 Pro Max", wants: "iPhone 17 Pro", listingUrl: "" },
    ],
  };
}

function buildInvite(): ChainInvite {
  const validation = validateChainInviteInput(buildValidPayload());
  assert.equal(validation.success, true);
  if (!validation.success) throw new Error("unreachable");
  return validation.data;
}

test("validateChainInviteInput accepts a valid 3-participant chain", () => {
  const result = validateChainInviteInput(buildValidPayload());
  assert.equal(result.success, true);
  if (!result.success) return;

  assert.equal(result.data.participants.length, 3);
  assert.equal(result.data.participants[0]?.id, "p1");
  assert.equal(result.data.participants[0]?.status, "pending");
  assert.equal(result.data.participants[2]?.listingUrl, null);
  assert.match(result.data.id, /^[a-f0-9]{12}$/);
});

test("validateChainInviteInput rejects a one-person ring and bad URLs", () => {
  const tooFew = validateChainInviteInput({
    title: "Zu klein",
    participants: [
      { label: "Mara", gives: "Ninjago", wants: "Star Wars" },
    ],
  });
  assert.equal(tooFew.success, false);

  const badUrl = validateChainInviteInput({
    ...buildValidPayload(),
    participants: buildValidPayload().participants.map((p, i) =>
      i === 0 ? { ...p, listingUrl: "javascript:alert(1)" } : p
    ),
  });
  assert.equal(badUrl.success, false);
});

test("chain status derives from participant responses", () => {
  const invite = buildInvite();
  assert.equal(deriveChainInviteStatus(invite), "pending");

  const first = applyChainInviteResponse({
    invite,
    participantId: "p1",
    decision: "accepted",
    contact: "sulz@example.com",
  });
  assert.equal(first.success, true);
  if (!first.success) return;
  assert.equal(deriveChainInviteStatus(first.invite), "pending");

  const second = applyChainInviteResponse({
    invite: first.invite,
    participantId: "p2",
    decision: "accepted",
  });
  assert.equal(second.success, true);
  if (!second.success) return;

  const third = applyChainInviteResponse({
    invite: second.invite,
    participantId: "p3",
    decision: "accepted",
    contact: "langwedel@example.com",
  });
  assert.equal(third.success, true);
  if (!third.success) return;
  assert.equal(deriveChainInviteStatus(third.invite), "accepted");
});

test("a single decline kills the chain and blocks further responses", () => {
  const invite = buildInvite();
  const declined = applyChainInviteResponse({
    invite,
    participantId: "p2",
    decision: "declined",
  });
  assert.equal(declined.success, true);
  if (!declined.success) return;
  assert.equal(deriveChainInviteStatus(declined.invite), "declined");

  const late = applyChainInviteResponse({
    invite: declined.invite,
    participantId: "p1",
    decision: "accepted",
  });
  assert.equal(late.success, false);
});

test("participants cannot respond twice and unknown participants are rejected", () => {
  const invite = buildInvite();
  const first = applyChainInviteResponse({ invite, participantId: "p1", decision: "accepted" });
  assert.equal(first.success, true);
  if (!first.success) return;

  const again = applyChainInviteResponse({
    invite: first.invite,
    participantId: "p1",
    decision: "declined",
  });
  assert.equal(again.success, false);

  const unknown = applyChainInviteResponse({
    invite: first.invite,
    participantId: "p99",
    decision: "accepted",
  });
  assert.equal(unknown.success, false);
});

function acceptAll(invite: ChainInvite) {
  return invite.participants.reduce((current, participant) => {
    const result = applyChainInviteResponse({
      invite: current,
      participantId: participant.id,
      decision: "accepted",
      contact: `${participant.id}@example.com`,
    });
    if (!result.success) throw new Error(result.message);
    return result.invite;
  }, invite);
}

test("a ring can be a direct swap between two people", () => {
  const result = validateChainInviteInput({
    title: "Direkttausch",
    participants: [
      { label: "Mara", gives: "PS5", wants: "Xbox" },
      { label: "Jonas", gives: "Xbox", wants: "PS5" },
    ],
  });
  assert.equal(result.success, true);
  if (!result.success) return;
  assert.equal(getChainInviteMode(result.data), "ring");

  const done = acceptAll(result.data);
  const mara = buildPersonalChainInvite(done, done.participants[0].token ?? "");
  assert.equal(mara?.receives, "Xbox");
  assert.equal(mara?.partners?.receivesFrom.label, "Jonas");
  assert.equal(mara?.partners?.givesTo.label, "Jonas");
});

test("an open-chain step has exactly one participant who receives first", () => {
  const step = { label: "Mara", gives: "Ninjago", wants: "Star Wars" };
  const result = validateChainInviteInput({
    mode: "open",
    title: "Schritt 1",
    participants: [step],
  });
  assert.equal(result.success, true);
  if (!result.success) return;
  assert.equal(getChainInviteMode(result.data), "open");

  const done = acceptAll(result.data);
  const personal = buildPersonalChainInvite(done, done.participants[0].token ?? "");
  assert.equal(personal?.receives, "Star Wars");
  assert.equal(personal?.gives, "Ninjago");
  assert.equal(personal?.status, "accepted");
  assert.equal(personal?.partners, null);

  assert.equal(
    validateChainInviteInput({ mode: "open", title: "Zwei", participants: [step, step] }).success,
    false
  );
});

test("every participant gets their own unguessable token", () => {
  const tokens = buildInvite().participants.map((participant) => participant.token ?? "");
  assert.ok(tokens.every((token) => /^[a-f0-9]{32}$/.test(token)));
  assert.equal(new Set(tokens).size, tokens.length);
});

test("an invite without tokens never matches an empty or undefined token", () => {
  const invite = buildInvite();
  const legacy: ChainInvite = {
    ...invite,
    participants: invite.participants.map((participant) => ({ ...participant, token: undefined })),
  };
  assert.equal(findParticipantByToken(legacy, ""), null);
  assert.equal(findParticipantByToken(legacy, "undefined"), null);
  assert.equal(buildPersonalChainInvite(legacy, ""), null);
});

test("the personal view shows only the own trade until everyone accepted", () => {
  const invite = buildInvite();
  const own = invite.participants[0];
  const pending = buildPersonalChainInvite(invite, own.token ?? "");
  assert.equal(pending?.gives, "iPhone 17 Pro Max");
  assert.equal(pending?.receives, "iPhone 16 Pro Max");
  assert.equal(pending?.partners, null);

  const serialized = JSON.stringify(pending);
  for (const other of invite.participants.slice(1)) {
    assert.equal(serialized.includes(other.label), false);
    assert.equal(serialized.includes(other.token ?? "missing"), false);
  }

  const done = buildPersonalChainInvite(acceptAll(invite), own.token ?? "");
  assert.deepEqual(done?.partners, {
    receivesFrom: { label: "Langwedel", contact: "p3@example.com" },
    givesTo: { label: "Amelie (Schwerin)", contact: "p2@example.com" },
  });
});
