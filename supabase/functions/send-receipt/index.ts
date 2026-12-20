// Supabase Edge Function: send-receipt
// Deploy with: supabase functions deploy send-receipt --no-verify-jwt
// Configure one email secret in Supabase Dashboard -> Edge Functions -> Secrets:
//   - RESEND_API_KEY (recommended: resend.com) + optional RECEIPT_FROM_EMAIL
//   - OR BREVO_API_KEY (brevo.com)
//   - OR SMTP_HOST / SMTP_PORT / SMTP_USER / SMTP_PASS (e.g. Gmail App Password)

import nodemailer from "npm:nodemailer@6.9.16";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type, x-receipt-secret",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

function escapeHtml(value: unknown): string {
  return String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function buildWebhookReceiptHtml(record: Record<string, unknown>, storeName: string): {
  to: string;
  subject: string;
  html: string;
  text: string;
  orderNumber: string;
} | null {
  const shipping = (record.shipping_address as Record<string, unknown>) || {};
  const guest = (record.guest_info as Record<string, unknown>) || {};
  const to = String(shipping.receiptEmail || shipping.email || guest.email || "").trim().toLowerCase();
  if (!to || !to.includes("@")) return null;

  const orderNumber = String(record.order_number || "GZ-ORDER");
  const totalAmount = Number(record.total_amount || 0).toFixed(2);
  const paymentStatus = String(record.payment_status || "Pending");
  const paymentMethod = String(record.payment_method || "KHQR");
  const deliveryMethod = String(shipping.deliveryMethod || "Phnom Penh Express");
  const items = Array.isArray(record.items) ? record.items : [];

  const itemLines = items
    .map((it: Record<string, unknown>) => {
      const qty = Number(it.quantity || 1);
      const price = Number(it.price || 0);
      return `<li><strong>${escapeHtml(it.name)}</strong> × ${qty} — $${(price * qty).toFixed(2)}</li>`;
    })
    .join("");

  const html = `
    <div style="font-family:Arial,sans-serif;max-width:600px;margin:auto;padding:24px;border:1px solid #e2e8f0;border-radius:12px;">
      <h2 style="margin:0 0 8px;color:#065f46;">${escapeHtml(storeName)} — Order Receipt</h2>
      <p style="color:#475569;margin:0 0 16px;">Order <strong>${escapeHtml(orderNumber)}</strong> • Payment: <strong>${escapeHtml(paymentMethod)} (${escapeHtml(paymentStatus)})</strong></p>
      <p style="color:#334155;">Customer: ${escapeHtml(shipping.fullName || "")} (${escapeHtml(shipping.phone || "")})<br/>
      Delivery: ${escapeHtml(deliveryMethod)} → ${escapeHtml(shipping.district || "")}</p>
      <ul>${itemLines}</ul>
      <p style="font-size:18px;font-weight:700;color:#059669;">Total: $${totalAmount}</p>
    </div>
  `;

  const text = `${storeName} Receipt\nOrder: ${orderNumber}\nPayment: ${paymentMethod} (${paymentStatus})\nTotal: $${totalAmount}`;
  const subject = paymentStatus === "Paid"
    ? `[${storeName}] Payment Confirmed Receipt — ${orderNumber}`
    : `[${storeName}] Order Receipt — ${orderNumber}`;

  return { to, subject, html, text, orderNumber };
}

async function logReceiptToSupabase(entry: {
  orderNumber: string;
  recipientEmail: string;
  provider: string;
  status: string;
  externalId?: string;
  errorMessage?: string;
}) {
  const supabaseUrl = Deno.env.get("SUPABASE_URL");
  const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if (!supabaseUrl || !serviceKey) return;

  try {
    await fetch(`${supabaseUrl}/rest/v1/email_receipts`, {
      method: "POST",
      headers: {
        apikey: serviceKey,
        Authorization: `Bearer ${serviceKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        order_number: entry.orderNumber,
        recipient_email: entry.recipientEmail,
        receipt_type: "order_receipt",
        provider: entry.provider,
        delivery_status: entry.status,
        external_id: entry.externalId || null,
        error_message: entry.errorMessage || null,
        sent_at: entry.status === "sent" ? new Date().toISOString() : null,
      }),
    });
  } catch (err) {
    console.warn("Could not write email_receipts log:", err);
  }
}

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: corsHeaders });
  }

  try {
    const body = await req.json();
    const storeName = String(body.storeName || Deno.env.get("STORE_NAME") || "G-Zen Phone Store");

    // Support both direct payload from backend and Supabase Database Webhook payload
    let to = String(body.to || body.recipientEmail || "").trim().toLowerCase();
    let subject = String(body.subject || "");
    let html = String(body.html || "");
    let text = String(body.text || "");
    let orderNumber = String(body.orderNumber || "UNKNOWN");

    if (!to && body.record) {
      const built = buildWebhookReceiptHtml(body.record, storeName);
      if (!built) {
        return new Response(
          JSON.stringify({ success: false, message: "No valid customer email found on webhook record." }),
          { status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" } }
        );
      }
      ({ to, subject, html, text, orderNumber } = built);
    }

    if (!to || !to.includes("@")) {
      return new Response(
        JSON.stringify({ success: false, message: "Valid recipient email (`to`) is required." }),
        { status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    const fromEmail = String(
      body.fromEmail || Deno.env.get("RECEIPT_FROM_EMAIL") || "onboarding@resend.dev"
    ).trim();
    const fromHeader = `${storeName} <${fromEmail}>`;

    // 1. Resend API (recommended for Supabase Edge Functions)
    const resendKey = Deno.env.get("RESEND_API_KEY");
    if (resendKey) {
      const resendRes = await fetch("https://api.resend.com/emails", {
        method: "POST",
        headers: {
          Authorization: `Bearer ${resendKey}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          from: fromHeader,
          to: [to],
          subject: subject || `[${storeName}] Order Receipt — ${orderNumber}`,
          html,
          text,
        }),
      });
      const resendData = await resendRes.json();
      if (!resendRes.ok) {
        await logReceiptToSupabase({
          orderNumber,
          recipientEmail: to,
          provider: "supabase-resend",
          status: "failed",
          errorMessage: resendData?.message || `HTTP ${resendRes.status}`,
        });
        return new Response(
          JSON.stringify({ success: false, provider: "supabase-resend", message: resendData?.message || "Resend API rejected email.", details: resendData }),
          { status: resendRes.status, headers: { ...corsHeaders, "Content-Type": "application/json" } }
        );
      }

      await logReceiptToSupabase({
        orderNumber,
        recipientEmail: to,
        provider: "supabase-resend",
        status: "sent",
        externalId: resendData?.id,
      });

      return new Response(
        JSON.stringify({
          success: true,
          provider: "supabase-resend",
          messageId: resendData?.id,
          recipientEmail: to,
          message: `Receipt email sent via Supabase Edge Function (Resend) to ${to}.`,
        }),
        { status: 200, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    // 2. Brevo Transactional API
    const brevoKey = Deno.env.get("BREVO_API_KEY");
    if (brevoKey) {
      const brevoRes = await fetch("https://api.brevo.com/v3/smtp/email", {
        method: "POST",
        headers: {
          "api-key": brevoKey,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          sender: { name: storeName, email: fromEmail },
          to: [{ email: to }],
          subject: subject || `[${storeName}] Order Receipt — ${orderNumber}`,
          htmlContent: html,
          textContent: text,
        }),
      });
      const brevoData = await brevoRes.json();
      if (!brevoRes.ok) {
        await logReceiptToSupabase({
          orderNumber,
          recipientEmail: to,
          provider: "supabase-brevo",
          status: "failed",
          errorMessage: brevoData?.message || `HTTP ${brevoRes.status}`,
        });
        return new Response(
          JSON.stringify({ success: false, provider: "supabase-brevo", message: brevoData?.message || "Brevo API rejected email." }),
          { status: brevoRes.status, headers: { ...corsHeaders, "Content-Type": "application/json" } }
        );
      }

      await logReceiptToSupabase({
        orderNumber,
        recipientEmail: to,
        provider: "supabase-brevo",
        status: "sent",
        externalId: brevoData?.messageId,
      });

      return new Response(
        JSON.stringify({
          success: true,
          provider: "supabase-brevo",
          messageId: brevoData?.messageId,
          recipientEmail: to,
          message: `Receipt email sent via Supabase Edge Function (Brevo) to ${to}.`,
        }),
        { status: 200, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    // 3. Direct SMTP inside Supabase Edge Function (e.g., Gmail App Password set in Supabase Secrets)
    const smtpUser = Deno.env.get("SMTP_USER");
    const smtpPass = Deno.env.get("SMTP_PASS")?.replace(/\s+/g, "");
    const smtpHost = Deno.env.get("SMTP_HOST") || (smtpUser?.endsWith("@gmail.com") ? "smtp.gmail.com" : "");
    const smtpPort = Number(Deno.env.get("SMTP_PORT") || 465);

    if (smtpHost && smtpUser && smtpPass) {
      const transporter = nodemailer.createTransport({
        host: smtpHost,
        port: smtpPort,
        secure: smtpPort === 465,
        auth: { user: smtpUser, pass: smtpPass },
      });

      const info = await transporter.sendMail({
        from: `"${storeName}" <${smtpUser}>`,
        to,
        subject: subject || `[${storeName}] Order Receipt — ${orderNumber}`,
        text,
        html,
      });

      await logReceiptToSupabase({
        orderNumber,
        recipientEmail: to,
        provider: "supabase-smtp",
        status: "sent",
        externalId: info.messageId,
      });

      return new Response(
        JSON.stringify({
          success: true,
          provider: "supabase-smtp",
          messageId: info.messageId,
          recipientEmail: to,
          message: `Receipt email sent via Supabase Edge Function (SMTP) to ${to}.`,
        }),
        { status: 200, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    return new Response(
      JSON.stringify({
        success: false,
        message: "Supabase Edge Function is deployed, but no email provider secret (RESEND_API_KEY, BREVO_API_KEY, or SMTP_USER/SMTP_PASS) is set in Supabase Secrets.",
      }),
      { status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" } }
    );
  } catch (err) {
    return new Response(
      JSON.stringify({ success: false, message: (err as Error).message || "Unexpected Edge Function error." }),
      { status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" } }
    );
  }
});
