import { CartProvider } from '@/components/Cart';
import Promo from '@/components/Promo';
import ClubBar from '@/components/ClubBar';
import { Nieve } from '@/components/Navidad';
import Medidor from '@/components/Medidor';
import Header from '@/components/Header';
import { Footer } from '@/components/Sections';
import { getPublishedContent } from '@/lib/site-store';
import { WhatsAppFlotante } from '@/components/Tienda';

export default async function ShopLayout({ children }: { children: React.ReactNode }) {
  // Chat de la tienda (Agente Connect de Nodaria Connect IA): CONNECT_IA_URL + CONNECT_IA_AGENTE_KEY en el .env
  const agente = process.env.CONNECT_IA_URL && process.env.CONNECT_IA_AGENTE_KEY ? { url: process.env.CONNECT_IA_URL.replace(/\/+$/, ''), key: process.env.CONNECT_IA_AGENTE_KEY } : null;
  const { promo, social, news } = await getPublishedContent();
  return (
    <CartProvider>
      <Promo show={promo.show} text={promo.text} />
      <ClubBar c={news} />
      <Header />
      {children}
      <Footer social={social} />
      <WhatsAppFlotante url={social.whatsapp} izquierda={!!agente} />
      <Nieve />
      <Medidor />
      {agente && <script src={`${agente.url}/v1/agent/widget.js`} data-key={agente.key} async />}
    </CartProvider>
  );
}
