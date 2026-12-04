import "./style.css";
export const metadata = {
  title: "Shelf Life",
  description: "A shared grocery inventory for your household",
};
export default function Layout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
