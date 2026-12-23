import test from "node:test";
import assert from "node:assert/strict";

import {
  applyChainInviteResponse,
  validateChainInviteInput,
  type ChainInvite,
} from "@/lib/chain-invites";
import {
  buildChainInviteNotifications,
  isLikelyEmail,
  sendChainInviteNotifications,
} from "@/lib/chain-notifications";

function buildInvite(): ChainInvite {
  const validation = validateChainInviteInput({
    title: "Apple-Kaskade",
    participants: [
      { label: "Sulz (Essen)", gives: "17 Pro Max", wants: "16 Pro Max" },
      { label: "Amelie (Schwerin)", gives: "17 Pro", wants: "17 Pro Max" },
      { label: "Langwedel", gives: "16 Pro Max", wants: "17 Pro" },
    ],
  });
  assert.equal(validation.success, true);
  if (!validation.success) throw new Error("unreachable");
  return validation.data;
}

function accept(invite: ChainInvite, participantId: string, contact?: string): ChainInvite {
  const result = applyChainInviteResponse({
    invite,
    participantId,
    decision: "accepted",
    contact,
  });
  assert.equal(result.success, true);
  if (!result.success) throw new Error("unreachable");
  return result.invite;
}

test("isLikelyEmail separates emails from phone numbers and junk", () => {
  assert.equal(isLikelyEmail("mara@example.com"), true);
  assert.equal(isLikelyEmail("  mara@example.com  "), true);
  assert.equal(isLikelyEmail("0176 1234567"), false);
  assert.equal(isLikelyEmail("Telegram: @mara"), false);
  assert.equal(isLikelyEmail(""), false);
  assert.equal(isLikelyEmail(null), false);
});

function notify(
  invite: ChainInvite,
  respondedParticipantId: string,
  decision: "accepted" | "declined",
  operatorEmail: string | null = "omer@example.com"
) {
  return buildChainInviteNotifications({
    invite,
    respondedParticipantId,
    decision,
    baseUrl: "https://example.com/",
    operatorEmail,
  });
}

test("first acceptance notifies only the operator, with the contact", () => {
  const notifications = notify(accept(buildInvite(), "p1", "sulz@example.com"), "p1", "accepted");

  assert.deepEqual(notifications.map((entry) => entry.recipient), ["omer@example.com"]);
  assert.match(notifications[0].subject, /Sulz \(Essen\) hat zugesagt \(1\/3\)/);
  assert.match(notifications[0].text, /sulz@example\.com/);
  assert.match(notifications[0].text, /https:\/\/example\.com\/admin\/chains/);
});

test("participants get their own personal link and no names", () => {
  let invite = accept(buildInvite(), "p1", "sulz@example.com");
  invite = accept(invite, "p2", "0176 999999");
  invite = accept(invite, "p3", "langwedel@example.com");

  const notifications = notify(invite, "p3", "accepted");
  assert.deepEqual(
    notifications.map((entry) => entry.recipient).sort(),
    ["omer@example.com", "sulz@example.com"],
    "responder excluded, phone-number contact excluded, operator included"
  );

  const sulz = notifications.find((entry) => entry.recipient === "sulz@example.com");
  assert.match(sulz?.subject ?? "", /Alle haben zugesagt/);
  assert.ok(sulz?.text.includes(`/chain/${invite.id}/${invite.participants[0].token}`));
  assert.equal(sulz?.text.includes("Langwedel"), false);
  assert.equal(sulz?.text.includes(invite.participants[2].token ?? "missing"), false);
});

test("a decline tells participants without naming who declined", () => {
  const declined = applyChainInviteResponse({
    invite: accept(buildInvite(), "p1", "sulz@example.com"),
    participantId: "p2",
    decision: "declined",
  });
  if (!declined.success) throw new Error("unreachable");

  const notifications = notify(declined.invite, "p2", "declined");
  const operator = notifications.find((entry) => entry.recipient === "omer@example.com");
  const sulz = notifications.find((entry) => entry.recipient === "sulz@example.com");

  assert.match(operator?.text ?? "", /Amelie \(Schwerin\) hat .* abgesagt/);
  assert.match(sulz?.subject ?? "", /geplatzt/);
  assert.equal(sulz?.text.includes("Amelie"), false);
});

test("no recipients means no notification, and operator email is deduped", () => {
  const invite = accept(buildInvite(), "p1");
  assert.deepEqual(notify(invite, "p1", "accepted", null), []);

  const full = accept(accept(invite, "p2", "omer@example.com"), "p3");
  assert.deepEqual(
    notify(full, "p3", "accepted", "Omer@Example.com").map((entry) => entry.recipient),
    ["omer@example.com"]
  );
});

test("sendChainInviteNotifications is a no-op without RESEND_API_KEY", async () => {
  const invite = accept(buildInvite(), "p1", "sulz@example.com");

  const result = await sendChainInviteNotifications(
    {
      invite,
      respondedParticipantId: "p1",
      decision: "accepted",
      baseUrl: "https://example.com",
    },
    { CHAIN_NOTIFY_EMAIL: "omer@example.com" } as NodeJS.ProcessEnv
  );

  assert.deepEqual(result, { sent: 0 });
});
