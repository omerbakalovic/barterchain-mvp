import { NextResponse } from "next/server";

import { canAccessAdminSignals } from "@/lib/admin-access";
import {
  buildPersonalInvitePath,
  deriveChainInviteStatus,
  validateChainInviteInput,
} from "@/lib/chain-invites";
import {
  ChainInviteStorageError,
  createStoredChainInvite,
  readChainInvites,
} from "@/lib/chain-invite-store";

// Both handlers check the admin key first, so the cause can be shown here.
function storageErrorResponse(error: unknown) {
  if (!(error instanceof ChainInviteStorageError)) {
    throw error;
  }

  return NextResponse.json(
    { message: `${error.message}. Check that the Supabase project is running.` },
    { status: 503 }
  );
}

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);

  if (!canAccessAdminSignals({ key: searchParams.get("key") })) {
    return NextResponse.json({ message: "Not found." }, { status: 404 });
  }

  try {
    const invites = await readChainInvites();

    return NextResponse.json({
      invites: invites.map((invite) => ({
        ...invite,
        status: deriveChainInviteStatus(invite),
      })),
      count: invites.length,
    });
  } catch (error) {
    return storageErrorResponse(error);
  }
}

export async function POST(request: Request) {
  let payload: Record<string, unknown>;

  try {
    payload = (await request.json()) as Record<string, unknown>;
  } catch {
    return NextResponse.json(
      { message: "Please send a valid JSON payload." },
      { status: 400 }
    );
  }

  if (!canAccessAdminSignals({ key: `${payload.key ?? ""}` })) {
    return NextResponse.json({ message: "Not found." }, { status: 404 });
  }

  const validation = validateChainInviteInput(payload);

  if (!validation.success) {
    return NextResponse.json(
      { message: validation.errors[0], errors: validation.errors },
      { status: 400 }
    );
  }

  try {
    await createStoredChainInvite(validation.data);
  } catch (error) {
    return storageErrorResponse(error);
  }

  return NextResponse.json(
    {
      message: "Chain invite created.",
      invite: validation.data,
      links: validation.data.participants.map((participant) => ({
        label: participant.label,
        path: buildPersonalInvitePath(validation.data.id, participant.token ?? ""),
      })),
    },
    { status: 201 }
  );
}
