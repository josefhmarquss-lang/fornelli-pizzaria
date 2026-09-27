import type { Metadata } from 'next';
import './globals.css';

export const metadata: Metadata = {
  title: 'Fornelli Pizzaria — Peça online',
  description:
    'Pizzaria especializada em pizzas salgadas e doces, com opções de sabores tradicionais e especiais. Peça online para delivery ou retirada em Maceió, AL.',
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="pt-BR">
      <head>
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="anonymous" />
        <link
          href="https://fonts.googleapis.com/css2?family=Playfair+Display:wght@600;700;800&family=Inter:wght@400;500;600;700&display=swap"
          rel="stylesheet"
        />
      </head>
      <body className="font-sans antialiased">{children}</body>
    </html>
  );
}
