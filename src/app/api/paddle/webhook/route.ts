
import { createHmac, timingSafeEqual } from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import { createClient as createSupabaseClient } from "@supabase/supabase-js";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type PaddleItem = {
  quantity?: number;
  price_id?: string;
  price?: { id?: string };
};

type PaddleTransaction = {
  id?: string;
  status?: string;
  currency_code?: string;
  custom_data?: Record<string, unknown> | null;
  items?: PaddleItem[];
  details?: {
    totals?: {
      subtotal?: string;
      total?: string;
      grand_total?: string;
    };
  };
};

type PaddleEvent = {
  event_id?: string;
  event_type?: string;
  data?: PaddleTransaction;
};

function verifyPaddleSignature(
  rawBody: string,
  signatureHeader: string,
  secret: string
) {
  const parts = signatureHeader.split(";").map((part) => part.trim());

  const timestamp = parts
    .find((part) => part.startsWith("ts="))
    ?.slice(3);

  const signatures = parts
    .filter((part) => part.startsWith("h1="))
    .map((part) => part.slice(3));

  if (!timestamp || !signatures.length || !/^\d+$/.test(timestamp)) {
    return false;
  }

  const ageSeconds = Math.abs(Date.now() / 1000 - Number(timestamp));

  if (ageSeconds > 300) {
    return false;
  }

  const signedPayload = `${timestamp}:${rawBody}`;

  const expected = createHmac("sha256", secret)
    .update(signedPayload)
    .digest();

  return signatures.some((candidate) => {
    if (!/^[a-f0-9]{64}$/i.test(candidate)) {
      return false;
    }

    const received = Buffer.from(candidate, "hex");

    return (
      received.length === expected.length &&
      timingSafeEqual(received, expected)
    );
  });
}

export async function POST(request: NextRequest) {
  const webhookSecret = process.env.PADDLE_WEBHOOK_SECRET;
  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;

  const serviceKey =
    process.env.SUPABASE_SECRET_KEY ||
    process.env.SUPABASE_SERVICE_ROLE_KEY;

  const expectedPriceId = process.env.NEXT_PUBLIC_PADDLE_PRICE_ID;

  if (!webhookSecret || !supabaseUrl || !serviceKey || !expectedPriceId) {
    return NextResponse.json(
      { error: "Webhook server configuration is incomplete." },
      { status: 500 }
    );
  }

  const rawBody = await request.text();
  const signature = request.headers.get("paddle-signature") ?? "";

  if (!verifyPaddleSignature(rawBody, signature, webhookSecret)) {
    return NextResponse.json(
      { error: "Invalid Paddle signature." },
      { status: 400 }
    );
  }

  let event: PaddleEvent;

  try {
    event = JSON.parse(rawBody) as PaddleEvent;
  } catch {
    return NextResponse.json(
      { error: "Invalid event payload." },
      { status: 400 }
    );
  }

  if (!event.event_id || !event.event_type) {
    return NextResponse.json(
      { error: "Missing Paddle event identifiers." },
      { status: 400 }
    );
  }

  // Acknowledge event types that are not used for access fulfillment.
  if (event.event_type !== "transaction.completed") {
    return NextResponse.json({ received: true, ignored: true });
  }

  const transaction = event.data;
  const transactionId = transaction?.id;
  const accessRequestId = transaction?.custom_data?.access_request_id;

  const items = transaction?.items ?? [];

  const matchingItem = items.find(
    (item) =>
      item.price_id === expectedPriceId ||
      item.price?.id === expectedPriceId
  );

  const quantity = matchingItem?.quantity ?? 0;

  // Paddle's subtotal excludes tax. Validate the final amount charged.
  const finalTotal = Number(
    transaction?.details?.totals?.grand_total ??
      transaction?.details?.totals?.total ??
      NaN
  );

  if (
    !transactionId ||
    transaction?.status !== "completed" ||
    transaction.currency_code !== "USD" ||
    typeof accessRequestId !== "string" ||
    !/^[0-9a-f-]{36}$/i.test(accessRequestId) ||
    !matchingItem ||
    quantity !== 1 ||
    finalTotal !== 1900
  ) {
    return NextResponse.json(
      { error: "Transaction does not match Waypoint Business Access." },
      { status: 400 }
    );
  }

  const admin = createSupabaseClient(supabaseUrl, serviceKey, {
    auth: {
      autoRefreshToken: false,
      persistSession: false,
    },
  });

  // Check whether this event has already been processed.
  const { data: existingEvent, error: lookupError } = await admin
    .from("paddle_webhook_events")
    .select("event_id,processing_status")
    .eq("event_id", event.event_id)
    .maybeSingle();

  if (lookupError) {
    return NextResponse.json(
      { error: "Could not check webhook idempotency." },
      { status: 500 }
    );
  }

  if (existingEvent?.processing_status === "processed") {
    return NextResponse.json({
      received: true,
      duplicate: true,
    });
  }

  // Record new events. If another delivery inserted the event first,
  // continue processing rather than failing the retry.
  if (!existingEvent) {
    const { error: eventInsertError } = await admin
      .from("paddle_webhook_events")
      .insert({
        event_id: event.event_id,
        event_type: event.event_type,
        transaction_id: transactionId,
        processing_status: "processing",
      });

    if (eventInsertError && eventInsertError.code !== "23505") {
      return NextResponse.json(
        { error: "Could not record webhook event." },
        { status: 500 }
      );
    }
  }

  const { data: accessRequest, error: requestLookupError } = await admin
    .from("access_requests")
    .select(
      "id,email,payment_provider,status,paddle_price_id,paddle_transaction_id"
    )
    .eq("id", accessRequestId)
    .maybeSingle();

  if (requestLookupError) {
    return NextResponse.json(
      { error: "Could not locate the access request." },
      { status: 500 }
    );
  }

  if (!accessRequest) {
    return NextResponse.json(
      { error: "Access request not found." },
      { status: 404 }
    );
  }

  if (
    accessRequest.payment_provider !== "paddle" ||
    accessRequest.paddle_price_id !== expectedPriceId ||
    (accessRequest.paddle_transaction_id &&
      accessRequest.paddle_transaction_id !== transactionId)
  ) {
    return NextResponse.json(
      {
        error: "Access request does not match this Paddle transaction.",
      },
      { status: 409 }
    );
  }

  if (accessRequest.status === "awaiting_payment") {
    const now = new Date().toISOString();

    const { data: updatedRequest, error: updateError } = await admin
      .from("access_requests")
      .update({
        status: "approved",
        amount: 19,
        currency_code: "USD",
        transaction_reference: transactionId,
        paddle_transaction_id: transactionId,
        payment_date: now.slice(0, 10),
        reviewed_at: now,
        admin_notes:
          "Paddle Sandbox payment verified by signed transaction.completed webhook.",
      })
      .eq("id", accessRequestId)
      .eq("status", "awaiting_payment")
      .select("id")
      .maybeSingle();

    if (updateError) {
      return NextResponse.json(
        {
          error:
            "Payment was verified but the access request could not be updated.",
        },
        { status: 500 }
      );
    }

    // Another delivery may have updated the request concurrently.
    if (!updatedRequest) {
      const { data: latestRequest, error: latestRequestError } = await admin
        .from("access_requests")
        .select("status,paddle_transaction_id")
        .eq("id", accessRequestId)
        .maybeSingle();

      if (
        latestRequestError ||
        !latestRequest ||
        !["approved", "account_issued"].includes(latestRequest.status) ||
        latestRequest.paddle_transaction_id !== transactionId
      ) {
        return NextResponse.json(
          { error: "Access request could not be safely finalized." },
          { status: 409 }
        );
      }
    }
  } else if (!["approved", "account_issued"].includes(accessRequest.status)) {
    return NextResponse.json(
      { error: "Access request is not in a fulfillable state." },
      { status: 409 }
    );
  }

  const { error: markProcessedError } = await admin
    .from("paddle_webhook_events")
    .update({
      processing_status: "processed",
      processed_at: new Date().toISOString(),
    })
    .eq("event_id", event.event_id);

  if (markProcessedError) {
    return NextResponse.json(
      {
        error:
          "Payment was recorded, but the webhook event could not be finalized.",
      },
      { status: 500 }
    );
  }

  return NextResponse.json({
    received: true,
    fulfilled: true,
  });
}
