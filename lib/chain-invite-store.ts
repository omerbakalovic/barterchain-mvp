import { createClient } from "@supabase/supabase-js";
import { promises as fs } from "node:fs";
import path from "node:path";

import { type ChainInvite, type ChainInviteParticipant } from "@/lib/chain-invites";
import { getDataRoot, writeJsonFileSafe } from "@/lib/data-dir";

function getSupabaseClient(env: NodeJS.ProcessEnv = process.env) {
  const url = env.SUPABASE_URL;
  const serviceRoleKey = env.SUPABASE_SERVICE_ROLE_KEY;

  if (!url || !serviceRoleKey) {
    return null;
  }

  return createClient(url, serviceRoleKey, {
    auth: {
      persistSession: false,
      autoRefreshToken: false,
    },
  });
}

type ChainInviteRow = {
  id: string;
  title: string;
  note: string | null;
  participants: ChainInviteParticipant[];
  created_at: string;
  updated_at: string;
};

const ROW_COLUMNS = "id, title, note, participants, created_at, updated_at";

function toRow(invite: ChainInvite): ChainInviteRow {
  return {
    id: invite.id,
    title: invite.title,
    note: invite.note,
    participants: invite.participants,
    created_at: invite.createdAt,
    updated_at: invite.updatedAt,
  };
}

function fromRow(row: ChainInviteRow): ChainInvite {
  return {
    id: row.id,
    title: row.title,
    note: row.note,
    participants: Array.isArray(row.participants) ? row.participants : [],
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

function getChainInviteFilePath(env: NodeJS.ProcessEnv = process.env) {
  return path.join(getDataRoot(env), "chain-invites.json");
}

/**
 * Thrown when chains cannot be read from or saved to durable storage. Chains
 * carry real promises between people, so a database problem must never look
 * like an empty list, a missing chain, or a successful save.
 */
export class ChainInviteStorageError extends Error {
  constructor(action: string, detail: string) {
    super(`Could not ${action}: ${detail}`);
    this.name = "ChainInviteStorageError";
  }
}

function storageError(action: string, detail: string) {
  const error = new ChainInviteStorageError(action, detail.trim().slice(0, 200) || "unknown error");
  console.error(`[barterchain] ${error.message}`);
  return error;
}

/**
 * Local files are for development only. On Vercel the data folder is a
 * temporary directory that disappears with the server instance.
 */
function assertLocalFilesAreDurable(action: string, env: NodeJS.ProcessEnv) {
  const onVercel = env.VERCEL === "1" || Boolean(env.VERCEL_ENV);

  if (onVercel && !env.BARTERCHAIN_DATA_DIR?.trim()) {
    throw storageError(action, "no database is configured");
  }
}

async function readFromLocalFile(action: string, env: NodeJS.ProcessEnv) {
  assertLocalFilesAreDurable(action, env);

  return fs
    .readFile(getChainInviteFilePath(env), "utf8")
    .then((content) => JSON.parse(content) as ChainInvite[])
    .catch(() => [] as ChainInvite[]);
}

async function writeToLocalFile(action: string, invites: ChainInvite[], env: NodeJS.ProcessEnv) {
  const result = await writeJsonFileSafe(getChainInviteFilePath(env), invites);

  if (!result.persisted) {
    throw storageError(action, result.error ?? "");
  }
}

export async function readChainInvites(
  env: NodeJS.ProcessEnv = process.env
): Promise<ChainInvite[]> {
  const action = "load chains";
  const supabase = getSupabaseClient(env);

  if (supabase) {
    const { data, error } = await supabase
      .from("chain_invites")
      .select(ROW_COLUMNS)
      .order("created_at", { ascending: false });

    if (error || !data) {
      throw storageError(action, error?.message ?? "");
    }

    return (data as ChainInviteRow[]).map(fromRow);
  }

  const invites = await readFromLocalFile(action, env);
  return invites.sort((left, right) => right.createdAt.localeCompare(left.createdAt));
}

export async function createStoredChainInvite(
  invite: ChainInvite,
  env: NodeJS.ProcessEnv = process.env
): Promise<void> {
  const action = "save the chain";
  const supabase = getSupabaseClient(env);

  if (supabase) {
    // Reading the row back proves that it was really stored.
    const { data, error } = await supabase
      .from("chain_invites")
      .insert(toRow(invite))
      .select("id")
      .maybeSingle();

    if (error || !data) {
      throw storageError(action, error?.message ?? "the database did not confirm it");
    }

    return;
  }

  const invites = await readFromLocalFile(action, env);
  invites.push(invite);
  await writeToLocalFile(action, invites, env);
}

export async function findChainInviteById(
  id: string,
  env: NodeJS.ProcessEnv = process.env
): Promise<ChainInvite | null> {
  const action = "load the chain";
  const supabase = getSupabaseClient(env);

  if (supabase) {
    const { data, error } = await supabase
      .from("chain_invites")
      .select(ROW_COLUMNS)
      .eq("id", id)
      .maybeSingle();

    if (error) {
      throw storageError(action, error.message);
    }

    return data ? fromRow(data as ChainInviteRow) : null;
  }

  const invites = await readFromLocalFile(action, env);
  return invites.find((invite) => invite.id === id) ?? null;
}

export async function updateStoredChainInvite(
  invite: ChainInvite,
  env: NodeJS.ProcessEnv = process.env
): Promise<ChainInvite | null> {
  const action = "save the answer";
  const supabase = getSupabaseClient(env);

  if (supabase) {
    const { data, error } = await supabase
      .from("chain_invites")
      .update(toRow(invite))
      .eq("id", invite.id)
      .select("id")
      .maybeSingle();

    if (error) {
      throw storageError(action, error.message);
    }

    return data ? invite : null;
  }

  const invites = await readFromLocalFile(action, env);
  const index = invites.findIndex((entry) => entry.id === invite.id);

  if (index === -1) {
    return null;
  }

  invites[index] = invite;
  await writeToLocalFile(action, invites, env);
  return invite;
}
