import "./globals.css";
export const metadata = {
  title: "MediRemind • Medication assistant",
  description:
    "Daily medication schedule, refill tracking and caregiver alerts.",
  icons: { icon: "/favicon.svg" },
};
export default function Layout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
