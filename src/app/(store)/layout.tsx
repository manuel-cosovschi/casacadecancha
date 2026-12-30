import { CartProvider } from '@/components/cart/CartProvider';
import { CartDrawer } from '@/components/cart/CartDrawer';
import { AnnouncementBar } from '@/components/store/AnnouncementBar';
import { Header } from '@/components/store/Header';
import { Footer } from '@/components/store/Footer';
import { WhatsAppButton } from '@/components/store/WhatsAppButton';
import { Goat } from '@/components/store/Goat';
import { UtmCapture } from '@/components/store/UtmCapture';
import { TrafficTracker } from '@/components/store/TrafficTracker';
import { VacationGate, VacationBar } from '@/components/store/VacationGate';
import { PromoStrip } from '@/components/store/PromoStrip';
import { getAllSettings, vacationState } from '@/lib/settings';
import { getComercial } from '@/lib/comercial';
import { MASCOT_URL } from '@/lib/brand';

export default async function StoreLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const [settings, { promo }] = await Promise.all([getAllSettings(), getComercial()]);
  const vac = vacationState(settings);

  return (
    <CartProvider promo={promo}>
      <UtmCapture />
      <TrafficTracker />
      {vac.active ? (
        <>
          <VacationGate
            title={vac.title}
            subtitle={vac.subtitle}
            note={vac.note}
            whatsapp={settings.whatsapp?.number || ''}
            mascot={MASCOT_URL}
          />
          <VacationBar subtitle={vac.subtitle} />
        </>
      ) : (
        <AnnouncementBar data={settings.announcement_bar} />
      )}
      {/* No se anuncia si los pedidos están pausados por vacaciones. */}
      {!vac.active && promo.active && <PromoStrip promo={promo} />}
      <Header />
      <main className="min-h-[60vh]">{children}</main>
      <Footer data={settings.footer} />
      <WhatsAppButton data={settings.whatsapp} />
      <Goat />
      {!vac.active && <CartDrawer />}
    </CartProvider>
  );
}
