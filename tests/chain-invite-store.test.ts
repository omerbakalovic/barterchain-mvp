import test, { afterEach } from "node:test";
import assert from "node:assert/strict";
import { createServer, type IncomingMessage, type Server } from "node:http";
import { type AddressInfo } from "node:net";
import os from "node:os";
import path from "node:path";
import { access, mkdtemp, rm } from "node:fs/promises";

import { GET as listInvites, POST as createInvite } from "@/app/api/chain-invites/route";
import { POST as respond } from "@/app/api/chain-invites/[id]/respond/route";
import {
  ChainInviteStorageError,
  createStoredChainInvite,
  findChainInviteById,
  readChainInvites,
  updateStoredChainInvite,
} from "@/lib/chain-invite-store";
import { validateChainInviteInput, type ChainInvite } from "@/lib/chain-invites";

const ENV_KEYS = [
  "SUPABASE_URL",
  "SUPABASE_SERVICE_ROLE_KEY",
  "BARTERCHAIN_DATA_DIR",
  "VERCEL",
  "VERCEL_ENV",
  "ADMIN_SIGNALS_ACCESS_KEY",
] as const;
const originalEnv = ENV_KEYS.map((key) => [key, process.env[key]] as const);
const originalConsoleError = console.error;
const servers: Server[] = [];
const tempDirs: string[] = [];

afterEach(async () => {
  console.error = originalConsoleError;
  for (const [key, value] of originalEnv) {
    if (value === undefined) delete process.env[key];
    else process.env[key] = value;
  }
  for (const server of servers.splice(0)) {
    server.closeAllConnections();
    await new Promise((resolve) => server.close(resolve));
  }
  await Promise.all(tempDirs.splice(0).map((dir) => rm(dir, { recursive: true, force: true })));
});

const openStep = {
  title: "Schritt 1",
  mode: "open",
  participants: [{ label: "Mara", gives: "Lego 10698", wants: "Pokémon Karten" }],
};

function buildInvite(): ChainInvite {
  const validation = validateChainInviteInput(openStep);
  assert.ok(validation.success);
  return validation.data;
}

type Reply = { status: number; body: unknown };

async function useDatabase(reply: (request: IncomingMessage) => Reply) {
  const server = createServer((request, response) => {
    request.resume();
    request.on("end", () => {
      const { status, body } = reply(request);
      response.writeHead(status, { "Content-Type": "application/json" });
      response.end(typeof body === "string" ? body : JSON.stringify(body));
    });
  });
  servers.push(server);
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  await useSupabaseUrl(`http://127.0.0.1:${(server.address() as AddressInfo).port}`);
}

/** Also points local files at a temp folder, so a silent fallback would be visible there. */
async function useSupabaseUrl(url: string) {
  const dir = await mkdtemp(path.join(os.tmpdir(), "barterchain-store-"));
  tempDirs.push(dir);
  process.env.SUPABASE_URL = url;
  process.env.SUPABASE_SERVICE_ROLE_KEY = "test-key";
  process.env.BARTERCHAIN_DATA_DIR = dir;
  delete process.env.ADMIN_SIGNALS_ACCESS_KEY;
  console.error = () => {};
}

async function assertNoLocalFile() {
  await assert.rejects(access(path.join(process.env.BARTERCHAIN_DATA_DIR!, "chain-invites.json")));
}

async function assertEveryOperationFails() {
  const invite = buildInvite();
  await assert.rejects(createStoredChainInvite(invite), ChainInviteStorageError);
  await assert.rejects(readChainInvites(), ChainInviteStorageError);
  await assert.rejects(findChainInviteById(invite.id), ChainInviteStorageError);
  await assert.rejects(updateStoredChainInvite(invite), ChainInviteStorageError);
}

function createRequest() {
  return new Request("http://localhost:3000/api/chain-invites", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(openStep),
  });
}

test("a paused database fails every operation and writes no local file", async () => {
  await useDatabase(() => ({ status: 540, body: { message: "Project paused" } }));
  await assertEveryOperationFails();
  await assertNoLocalFile();
});

test("an unreachable database fails every operation and writes no local file", async () => {
  await useSupabaseUrl("http://127.0.0.1:1");
  await assertEveryOperationFails();
  await assertNoLocalFile();
});

test("a save the database does not confirm is an error", async () => {
  await useDatabase(() => ({ status: 404, body: "" }));
  await assert.rejects(createStoredChainInvite(buildInvite()), ChainInviteStorageError);
});

test("a working database stores the chain and a missing chain is still just missing", async () => {
  const invite = buildInvite();
  await useDatabase((request) => {
    if (request.method === "POST") return { status: 201, body: { id: invite.id } };
    if (request.method === "GET") return { status: 200, body: [] };
    if (request.url?.includes(invite.id)) return { status: 200, body: { id: invite.id } };
    // PostgREST's answer when an update that asks for one row matches none.
    return { status: 406, body: { code: "PGRST116", details: "The result contains 0 rows" } };
  });
  await createStoredChainInvite(invite);
  assert.deepEqual(await readChainInvites(), []);
  assert.equal(await findChainInviteById("missing"), null);
  assert.equal(await updateStoredChainInvite(invite), invite);
  assert.equal(await updateStoredChainInvite({ ...invite, id: "missing" }), null);
  await assertNoLocalFile();
});

test("Vercel without a database never uses its temporary folder", async () => {
  console.error = () => {};
  const env = { VERCEL: "1" } as unknown as NodeJS.ProcessEnv;
  await assert.rejects(createStoredChainInvite(buildInvite(), env), ChainInviteStorageError);
  await assert.rejects(readChainInvites(env), ChainInviteStorageError);
});

test("admin sees the cause and gets no link when the database is down", async () => {
  await useDatabase(() => ({ status: 540, body: { message: "Project paused" } }));

  const created = await createInvite(createRequest());
  const createdBody = (await created.json()) as { message: string; links?: unknown };
  assert.equal(created.status, 503);
  assert.match(createdBody.message, /Could not save the chain: Project paused/);
  assert.equal(createdBody.links, undefined);

  const listed = await listInvites(new Request("http://localhost:3000/api/chain-invites"));
  assert.equal(listed.status, 503);
});

test("a participant's answer is not reported as saved when saving fails", async () => {
  const invite = buildInvite();
  const row = {
    id: invite.id,
    title: invite.title,
    note: invite.note,
    participants: invite.participants,
    created_at: invite.createdAt,
    updated_at: invite.updatedAt,
  };
  await useDatabase((request) =>
    request.method === "GET"
      ? { status: 200, body: [row] }
      : { status: 540, body: { message: "Project paused" } }
  );

  const response = await respond(
    new Request(`http://localhost:3000/api/chain-invites/${invite.id}/respond`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ token: invite.participants[0].token, decision: "accepted" }),
    }),
    { params: Promise.resolve({ id: invite.id }) }
  );
  const body = (await response.json()) as { message: string; invite?: unknown };

  assert.equal(response.status, 503);
  assert.equal(body.invite, undefined);
  assert.doesNotMatch(body.message, /paused|supabase/i);
});
