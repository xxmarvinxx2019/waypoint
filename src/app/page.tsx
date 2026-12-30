import LandingPage from "./landing-page";

const softwareApplicationSchema = {
  "@context": "https://schema.org",
  "@type": "SoftwareApplication",
  name: "Waypoint",
  applicationCategory: "BusinessApplication",
  operatingSystem: "Web",
  description:
    "Business management software that helps small businesses manage sales, inventory, purchasing, expenses, and business performance in one connected workspace.",
};

export default function Home() {
  return (
    <>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{
          __html: JSON.stringify(softwareApplicationSchema).replace(/</g, "\\u003c"),
        }}
      />
      <LandingPage />
    </>
  );
}
