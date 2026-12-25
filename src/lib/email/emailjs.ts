/**
 * Server-side EmailJS adapter for Waypoint.
 * Keep EmailJS credentials on the server; never expose the private key via NEXT_PUBLIC_.
 */

type AccountProvisionedEmail = {
  email: string;
  fullName: string;
  companyName: string;
  temporaryPassword: string;
  loginUrl: string;
};

export type EmailDeliveryResult =
  | { sent: true }
  | { sent: false; reason: "not_configured" | "provider_error"; message: string };

export async function sendAccountProvisionedEmail(
  values: AccountProvisionedEmail,
): Promise<EmailDeliveryResult> {
  const serviceId = process.env.EMAILJS_SERVICE_ID;
  const templateId = process.env.EMAILJS_ACCOUNT_TEMPLATE_ID;
  const publicKey = process.env.EMAILJS_PUBLIC_KEY;
  const privateKey = process.env.EMAILJS_PRIVATE_KEY;

  if (!serviceId || !templateId || !publicKey || !privateKey) {
    return {
      sent: false,
      reason: "not_configured",
      message: "EmailJS is not fully configured. The account was created; share the credentials securely with the customer.",
    };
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
          temporary_password: values.temporaryPassword,
          login_url: values.loginUrl,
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
