import type { EmailDeliveryResult } from "@/lib/email/emailjs";

type PasswordSetupEmail = {
  email: string;
  fullName: string;
  companyName: string;
  setupUrl: string;
};

/** Sends a one-time Supabase password-recovery link through the configured EmailJS template. */
export async function sendPasswordSetupEmail(values: PasswordSetupEmail): Promise<EmailDeliveryResult> {
  const serviceId = process.env.EMAILJS_SERVICE_ID;
  const templateId = process.env.EMAILJS_PASSWORD_SETUP_TEMPLATE_ID;
  const publicKey = process.env.EMAILJS_PUBLIC_KEY;
  const privateKey = process.env.EMAILJS_PRIVATE_KEY;

  if (!serviceId || !templateId || !publicKey || !privateKey) {
    return { sent: false, reason: "not_configured", message: "EmailJS is not fully configured." };
  }

  try {
    const response = await fetch("https://api.emailjs.com/api/v1.0/email/send", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        service_id: serviceId,
        template_id: templateId,
        user_id: publicKey,
        accessToken: privateKey,
        template_params: {
          to_email: values.email,
          to_name: values.fullName,
          company_name: values.companyName,
          login_email: values.email,
          password_setup_url: values.setupUrl,
          login_url: `${new URL(values.setupUrl).origin}/login`,
        },
      }),
      cache: "no-store",
      signal: AbortSignal.timeout(12_000),
    });

    if (!response.ok) {
      const detail = (await response.text()).slice(0, 500);
      return {
        sent: false,
        reason: "provider_error",
        message: `EmailJS rejected the message (${response.status}). ${detail || "Check the EmailJS service and template settings."}`,
      };
    }

    return { sent: true };
  } catch (error) {
    return {
      sent: false,
      reason: "provider_error",
      message: error instanceof Error ? error.message : "EmailJS could not be reached.",
    };
  }
}
