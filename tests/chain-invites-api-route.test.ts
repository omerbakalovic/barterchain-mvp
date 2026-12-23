import test, { afterEach } from "node:test";
import assert from "node:assert/strict";
import os from "node:os";
import path from "node:path";
import { mkdtemp, rm } from "node:fs/promises";

import { GET as listInvites, POST as createInvite } from "@/app/api/chain-invites/route";
import { POST as respond } from "@/app/api/chain-invites/[id]/respond/route";

const originalDataDir = process.env.BARTERCHAIN_DATA_DIR;
const originalNodeEnv = process.env.NODE_ENV;
const originalAccessKey = process.env.ADMIN_SIGNALS_ACCESS_KEY;
const tempDirs: string[] = [];

async function useTempDataDir() {
  const dir = await mkdtemp(path.join(os.tmpdir(), "barterchain-invites-"));
  tempDirs.push(dir);
  process.env.BARTERCHAIN_DATA_DIR = dir;
  return dir;
}

afterEach(async () => {
  process.env.BARTERCHAIN_DATA_DIR = originalDataDir;
  if (originalNodeEnv === undefined) delete process.env.NODE_ENV;
  else process.env.NODE_ENV = originalNodeEnv;
  if (originalAccessKey === undefined) delete process.env.ADMIN_SIGNALS_ACCESS_KEY;
  else process.env.ADMIN_SIGNALS_ACCESS_KEY = originalAccessKey;

  await Promise.all(tempDirs.splice(0).map((dir) => rm(dir, { recursive: true, force: true })));
});

function buildCreateRequest(extra: Record<string, unknown> = {}) {
  return new Request("http://localhost:3000/api/chain-invites", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      title: "Apple-Kaskade",
      participants: [
        { label: "Sulz", gives: "17 Pro Max", wants: "16 Pro Max" },
        { label: "Amelie", gives: "17 Pro", wants: "17 Pro Max" },
        { label: "Langwedel", gives: "16 Pro Max", wants: "17 Pro" },
      ],
      ...extra,
    }),
  });
}

function respondRequest(id: string, body: Record<string, unknown>) {
  return [
    new Request(`http://localhost:3000/api/chain-invites/${id}/respond`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    }),
    { params: Promise.resolve({ id }) },
  ] as const;
}

type Created = {
  invite: { id: string; participants: Array<{ token: string }> };
  links: Array<{ label: string; path: string }>;
};

type Personal = {
  message: string;
  invite: {
    status: string;
    ownStatus: string;
    partners: { receivesFrom: { contact: string | null } } | null;
  };
};

async function createForTest(extra: Record<string, unknown> = {}) {
  const response = await createInvite(buildCreateRequest(extra));
  assert.equal(response.status, 201);
  const created = (await response.json()) as Created;
  return {
    id: created.invite.id,
    tokens: created.invite.participants.map((participant) => participant.token),
    links: created.links,
  };
}

test("full lifecycle: personal links, contacts revealed only when all accepted", async () => {
  await useTempDataDir();
  const { id, tokens, links } = await createForTest();
  assert.deepEqual(
    links.map((link) => link.path),
    tokens.map((token) => `/chain/${id}/${token}`)
  );

  const first = await respond(
    ...respondRequest(id, { token: tokens[0], decision: "accepted", contact: "sulz@example.com" })
  );
  assert.equal(first.status, 200);
  const firstPayload = (await first.json()) as Personal;
  assert.equal(firstPayload.invite.status, "pending");
  assert.equal(firstPayload.invite.ownStatus, "accepted");
  assert.equal(firstPayload.invite.partners, null, "contacts must stay hidden while pending");

  await respond(...respondRequest(id, { token: tokens[1], decision: "accepted" }));
  const last = await respond(...respondRequest(id, { token: tokens[2], decision: "accepted" }));
  const lastText = await last.text();
  const lastPayload = JSON.parse(lastText) as Personal;
  assert.equal(lastPayload.invite.status, "accepted");
  assert.equal(lastPayload.message, "Alle Teilnehmer haben zugesagt.");
  assert.equal(lastText.includes(tokens[0]), false, "other people's tokens must never leak");
});

test("nobody can respond with a participant id or a foreign token", async () => {
  await useTempDataDir();
  const { id } = await createForTest();
  const other = await createForTest();

  const byId = await respond(...respondRequest(id, { participantId: "p1", decision: "declined" }));
  assert.equal(byId.status, 400);

  const foreign = await respond(
    ...respondRequest(id, { token: other.tokens[0], decision: "declined" })
  );
  assert.equal(foreign.status, 404);
});

test("an open-chain step is complete after one acceptance", async () => {
  await useTempDataDir();
  const { id, tokens } = await createForTest({
    mode: "open",
    participants: [{ label: "Mara", gives: "Ninjago", wants: "Star Wars" }],
  });

  const response = await respond(...respondRequest(id, { token: tokens[0], decision: "accepted" }));
  const payload = (await response.json()) as Personal;
  assert.equal(payload.invite.status, "accepted");
  assert.equal(payload.message, "Zusage gespeichert.");
});

test("responding twice or after a decline returns 409", async () => {
  await useTempDataDir();
  const { id, tokens } = await createForTest();

  await respond(...respondRequest(id, { token: tokens[0], decision: "accepted" }));
  const again = await respond(...respondRequest(id, { token: tokens[0], decision: "accepted" }));
  assert.equal(again.status, 409);

  await respond(...respondRequest(id, { token: tokens[1], decision: "declined" }));
  const late = await respond(...respondRequest(id, { token: tokens[2], decision: "accepted" }));
  assert.equal(late.status, 409);
});

test("creation is gated by the admin key in production", async () => {
  await useTempDataDir();
  process.env.NODE_ENV = "production";
  process.env.ADMIN_SIGNALS_ACCESS_KEY = "secret";

  const withoutKey = await createInvite(buildCreateRequest());
  assert.equal(withoutKey.status, 404);

  const withKey = await createInvite(buildCreateRequest({ key: "secret" }));
  assert.equal(withKey.status, 201);
});

test("listing requires the admin key in production", async () => {
  await useTempDataDir();
  await createForTest();

  process.env.NODE_ENV = "production";
  process.env.ADMIN_SIGNALS_ACCESS_KEY = "secret";

  const blocked = await listInvites(new Request("http://localhost:3000/api/chain-invites"));
  assert.equal(blocked.status, 404);

  const allowed = await listInvites(
    new Request("http://localhost:3000/api/chain-invites?key=secret")
  );
  assert.equal(allowed.status, 200);
});

test("unknown chain and invalid payloads are rejected", async () => {
  await useTempDataDir();
  const { id, tokens } = await createForTest();

  const missing = await respond(
    ...respondRequest("nope", { token: tokens[0], decision: "accepted" })
  );
  assert.equal(missing.status, 404);

  const badDecision = await respond(
    ...respondRequest(id, { token: tokens[0], decision: "maybe" })
  );
  assert.equal(badDecision.status, 400);

  const noToken = await respond(...respondRequest(id, { decision: "accepted" }));
  assert.equal(noToken.status, 400);
});
