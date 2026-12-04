import './globals.css';

export const metadata = {
  title: 'Monitor Ruang Belajar — IoT Dashboard',
  description:
    'Dashboard monitoring realtime BH1750, BMP280, status MicroSD, dan kontrol LED 12V berbasis ESP32-S3 & Vercel Upstash Redis.',
};

export default function RootLayout({ children }) {
  return (
    <html lang="id">
      <body>{children}</body>
    </html>
  );
}
