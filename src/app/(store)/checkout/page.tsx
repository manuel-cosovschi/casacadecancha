import type { Metadata } from 'next';
import { CheckoutForm } from './CheckoutForm';
import { VacationNotice } from '@/components/store/VacationNotice';
import { getComercial } from '@/lib/comercial';
import { getAllSettings, vacationState } from '@/lib/settings';

export const metadata: Metadata = {
  title: 'Checkout',
  robots: { index: false },
};

export default async function CheckoutPage() {
  const settings = await getAllSettings();
  const vac = vacationState(settings);
  if (vac.active) {
    return (
      <VacationNotice
        title={vac.title}
        subtitle={vac.subtitle}
        whatsapp={settings.whatsapp?.number}
      />
    );
  }
  const transferText =
    settings.payments_transfer?.text ||
    'Pagá por transferencia bancaria y envianos el comprobante por WhatsApp.';
  const { mp_surcharge_pct } = await getComercial();

  return (
    <div className="container-page py-10">
      <h1 className="mb-8 text-3xl font-extrabold uppercase">Finalizar compra</h1>
      <CheckoutForm
        mpSurchargePct={mp_surcharge_pct}
        transferText={transferText}
        shipping={settings.shipping}
        shippingCalc={settings.shipping_calc}
      />
    </div>
  );
}
