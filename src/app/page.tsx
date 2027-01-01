export const metadata = {
  title: {
    absolute: "WhatsApp Server | Self-Hosted WhatsApp API Gateway & Automation",
  },
  description:
    "Self-hosted WhatsApp API gateway with multi-device Baileys engine, anti-ban throttling, autonomous agents, visual flow builder, and 99 REST API routes.",
  openGraph: {
    title: "WhatsApp Server | Self-Hosted WhatsApp API Gateway & Automation",
    description:
      "Self-hosted WhatsApp API gateway with multi-device Baileys engine, anti-ban throttling, autonomous agents, visual flow builder, and 99 REST API routes.",
    type: "website",
    url: process.env.NEXT_PUBLIC_APP_URL || "https://wa-server.app",
  },
  twitter: {
    card: "summary_large_image",
    title: "WhatsApp Server | Self-Hosted WhatsApp API Gateway & Automation",
    description:
      "Self-hosted WhatsApp API gateway with multi-device Baileys engine, anti-ban throttling, autonomous agents, visual flow builder, and 99 REST API routes.",
  },
};

// The current landing page is the self-contained white/green page in
// public/landing.html (source also kept at landing/index.html in the repo).
// The previous landing page is preserved at /old-landing.
export default function Home() {
  return (
    <iframe
      src="/landing.html"
      title="WhatsApp Server"
      style={{
        position: "fixed",
        inset: 0,
        width: "100%",
        height: "100dvh",
        border: 0,
        margin: 0,
        padding: 0,
        display: "block",
      }}
    />
  );
}
