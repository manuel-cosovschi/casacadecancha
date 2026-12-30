'use server';

import { createPublicClient } from '@/lib/supabase/public';
import { createClient } from '@/lib/supabase/server';
import { checkoutSchema, type CheckoutInput } from '@/lib/validation';
import { getAllSettings, vacationState } from '@/lib/settings';
import {
  quoteShipping,
  computeNationalShipping,
  mdpCostFromDrivingKm,
  estimateDrivingKm,
  haversineKm,
} from '@/lib/shipping';
import { geocodeMdp } from '@/lib/geocode';
import { drivingKm } from '@/lib/ruteo';
import type { ShippingCalcSettings } from '@/lib/types';
import { sendOrderPush } from '@/lib/push';
import { sendEmail } from '@/lib/email';

interface ActionResult {
  ok: boolean;
  orderNumber?: string;
  error?: string;
  /** Precio o stock cambiaron: el carrito tiene que volver a leerse. */
  recargar?: boolean;
}

export interface ShippingEstimate {
  cost: number;
  geocoded: boolean; // true si se pudo ubicar la dirección
  km?: number;
  needsZone: boolean; // true si hay que caer a elegir zona manual
}

/**
 * Kilómetros de manejo hasta una casa de Mar del Plata.
 *
 * Medidos contra el callejero real. Si el ruteador no contesta caemos a la
 * estimación geométrica de siempre: es peor, pero frenar la compra porque un
 * servicio de mapas está caído sería mucho peor.
 */
async function kmEnAutoHasta(
  coords: { lat: number; lng: number },
  calc: ShippingCalcSettings,
): Promise<number> {
  const origin = { lat: calc.origin_lat, lng: calc.origin_lng };
  const medidos = await drivingKm(origin, coords);
  if (medidos !== null) return medidos;
  return estimateDrivingKm(haversineKm(origin, coords), calc);
}

/** Calcula el costo de envío del lado del servidor (fuente de verdad). */
async function resolveShippingCost(
  data: CheckoutInput,
  calc: ShippingCalcSettings,
): Promise<number> {
  if (data.shipping_method === 'retiro') return 0;
  if (data.shipping_method === 'nacional') {
    return computeNationalShipping(data.province, calc);
  }
  // Mar del Plata
  if (!calc.mdp_charge) return 0;
  const fullAddress = [data.address, data.address_number].filter(Boolean).join(' ');
  if (fullAddress.trim().length >= 3) {
    const coords = await geocodeMdp(fullAddress);
    if (coords) {
      return mdpCostFromDrivingKm(await kmEnAutoHasta(coords, calc), calc);
    }
  }
  // Sin geolocalización: usar la zona elegida (validada contra settings) o el fallback.
  if (data.mdp_zone) {
    const zone = (calc.zones || '')
      .split('\n')
      .map((l) => l.split('|'))
      .find((p) => (p[0] || '').trim() === data.mdp_zone);
    if (zone) return Math.max(0, Number((zone[1] || '').trim()) || 0);
  }
  return calc.mdp_fallback || 0;
}

/** Estima el envío en MdP a partir de una dirección (para mostrarlo antes de confirmar). */
export async function estimateMdpShipping(address: string): Promise<ShippingEstimate> {
  const settings = await getAllSettings();
  const calc = settings.shipping_calc as ShippingCalcSettings;
  if (!calc?.mdp_charge) return { cost: 0, geocoded: true, needsZone: false };
  const coords = address.trim().length >= 3 ? await geocodeMdp(address) : null;
  if (!coords) {
    return { cost: calc.mdp_fallback || 0, geocoded: false, needsZone: true };
  }
  const km = await kmEnAutoHasta(coords, calc);
  return {
    cost: mdpCostFromDrivingKm(km, calc),
    geocoded: true,
    km: Math.round(km * 10) / 10,
    needsZone: false,
  };
}

/** Guarda el carrito (para recordatorio si no se completa la compra). */
export async function saveCart(input: {
  email: string;
  phone?: string | null;
  items: { name: string; quantity: number; size?: string; price?: number }[];
  subtotal: number;
}): Promise<void> {
  if (!input.email || !input.email.includes('@')) return;
  try {
    const supabase = await createClient();
    await supabase.rpc('save_abandoned_cart', {
      p_email: input.email.toLowerCase().trim(),
      p_phone: input.phone || null,
      p_items: input.items,
      p_subtotal: input.subtotal,
    });
  } catch {
    /* no-op */
  }
}

/**
 * Crea un pedido con estado pending_payment.
 *
 * Precio, promo, stock y total los resuelve la base en una sola transacción
 * (`storefront_create_order`). De acá sale qué se compró y cuánto cuesta el envío.
 */
export async function createOrder(input: CheckoutInput): Promise<ActionResult> {
  const parsed = checkoutSchema.safeParse(input);
  if (!parsed.success) {
    return { ok: false, error: parsed.error.issues[0]?.message || 'Datos inválidos' };
  }
  const data = parsed.data;

  let supabase;
  try {
    supabase = await createClient();
  } catch {
    return { ok: false, error: 'El sistema de pedidos no está configurado.' };
  }

  const settings = await getAllSettings();
  // Vacaciones: los pedidos por la web están pausados.
  const vac = vacationState(settings);
  if (vac.active) {
    return {
      ok: false,
      error: `Estamos de vacaciones y los pedidos están pausados. ${vac.subtitle || ''}`.trim(),
    };
  }

  const pub = createPublicClient();
  const { data: preventa } = await pub
    .from('product_variants')
    .select('id, products(name, preorder)')
    .in('id', data.items.map((i) => i.variantId));
  const enPreventa = (preventa ?? []).some((v: any) => v.products?.preorder);
  const itemNotes = data.items
    .filter((i) => i.note?.trim())
    .map((i) => {
      const p = (preventa ?? []).find((v) => v.id === i.variantId) as any;
      return `${p?.products?.name ?? 'Producto'} → ${i.note!.trim()}`;
    });

  const shippingQuote = quoteShipping(data.shipping_method, settings.shipping);
  const calc = settings.shipping_calc as ShippingCalcSettings;
  const shippingCost = await resolveShippingCost(data, calc);

  // Crear pedido vía RPC SECURITY DEFINER (intake seguro sin service role)
  const shippingLabel =
    shippingCost > 0
      ? `${shippingQuote.label} ($${shippingCost.toLocaleString('es-AR')})`
      : `${shippingQuote.label} (sin cargo)`;
  const shippingNote = shippingQuote.note;
  // Info de entrega para el admin: tipo de vivienda y horarios de disponibilidad (MdP).
  const deliveryInfo =
    data.shipping_method !== 'retiro'
      ? [
          data.housing_type
            ? `Vivienda: ${data.housing_type === 'departamento' ? 'Departamento' : 'Casa'}`
            : null,
          data.availability ? `Disponible: ${data.availability}` : null,
        ]
          .filter(Boolean)
          .join(' · ')
      : '';
  const preorderNote = enPreventa ? 'PREVENTA: se cobra ahora la seña del 50%. El resto se paga al recibir.' : '';
  const boxNote = itemNotes.length > 0 ? `Mystery Box · ${itemNotes.join(' | ')}` : '';
  const combinedNotes = [
    data.notes,
    deliveryInfo,
    preorderNote,
    boxNote,
    shippingNote,
  ]
    .filter(Boolean)
    .join(' · ');

  // En MdP y retiro la provincia/ciudad se autocompletan (son locales).
  const isLocal = data.shipping_method !== 'nacional';
  const effProvince = isLocal ? 'Buenos Aires' : data.province;
  const effCity = isLocal ? 'Mar del Plata' : data.city;

  const payload = {
    expected_total: data.expected_total ?? null,
    customer: {
      first_name: data.first_name,
      last_name: data.last_name,
      phone: data.phone,
      email: data.email,
      dni: data.dni || null,
      province: effProvince,
      city: effCity,
      postal_code: data.postal_code || null,
      address: [data.address, data.address_number, data.floor].filter(Boolean).join(' ') || null,
      utm_source: data.attribution?.utm_source || null,
      utm_medium: data.attribution?.utm_medium || null,
      utm_campaign: data.attribution?.utm_campaign || null,
    },
    order: {
      shipping_cost: shippingCost,
      payment_method: data.payment_method,
      shipping_method: shippingLabel,
      customer_name: `${data.first_name} ${data.last_name}`,
      customer_phone: data.phone,
      customer_email: data.email,
      province: effProvince,
      city: effCity,
      address:
        [data.address, data.address_number, data.floor, data.references]
          .filter(Boolean)
          .join(' ') || null,
      postal_code: data.postal_code || null,
      notes: combinedNotes || null,
      utm_source: data.attribution?.utm_source || null,
      utm_medium: data.attribution?.utm_medium || null,
      utm_campaign: data.attribution?.utm_campaign || null,
      utm_content: data.attribution?.utm_content || null,
      utm_term: data.attribution?.utm_term || null,
      fbclid: data.attribution?.fbclid || null,
      referrer: data.attribution?.referrer || null,
      landing_page: data.attribution?.landing_page || null,
      device: data.attribution?.device || null,
    },
    items: data.items.map((i) => ({ variant_id: i.variantId, quantity: i.quantity })),
  };

  const { data: orderNumber, error: rpcErr } = await supabase.rpc(
    'storefront_create_order',
    { p: payload },
  );

  if (rpcErr || !orderNumber) {
    if ((rpcErr?.message || '').includes('PRECIO_CAMBIO')) {
      return {
        ok: false,
        recargar: true,
        error: 'Cambió un precio o el costo de envío mientras comprabas. Actualizamos el total: revisalo y volvé a confirmar.',
      };
    }
    if ((rpcErr?.message || '').includes('NO_DISPONIBLE')) {
      return {
        ok: false,
        recargar: true,
        error: 'Un producto del carrito ya no está disponible. Revisá el carrito y volvé a confirmar.',
      };
    }
    // La reserva de stock corre condicionada dentro del RPC: si entre el
    // control de arriba y ese momento entró otro pedido por la misma última
    // camiseta, corta con SIN_STOCK. Decirle "intentá de nuevo" a alguien que
    // se quedó sin la camiseta es mandarlo a reintentar algo que no va a
    // funcionar nunca; mejor que sepa qué pasó.
    const agotado = (rpcErr?.message || '').startsWith('SIN_STOCK:');
    if (agotado) {
      const nombre = rpcErr!.message.slice('SIN_STOCK:'.length).trim();
      return {
        ok: false,
        recargar: true,
        error: nombre
          ? `Se agotó ${nombre} mientras completabas el pedido. Sacalo del carrito para seguir.`
          : 'Se agotó un producto del carrito mientras completabas el pedido.',
      };
    }
    return { ok: false, error: 'No se pudo registrar el pedido. Intentá de nuevo.' };
  }

  // Marcar el carrito como convertido (no enviar recordatorio).
  try {
    await supabase.rpc('mark_cart_converted', { p_email: data.email.toLowerCase().trim() });
  } catch {
    /* no-op */
  }

  // Avisos al administrador (push + email). Best-effort.
  const num = orderNumber as string;
  const { data: creado } = await pub.rpc('storefront_get_order', { p_order_number: num });
  const total = Number((creado as any)?.total ?? data.expected_total ?? 0);
  await sendOrderPush(num, total, 'web');
  const adminEmail = process.env.ADMIN_EMAIL;
  if (adminEmail) {
    await sendEmail({
      to: adminEmail,
      subject: `🛒 Nuevo pedido #${num}`,
      html: `<div style="font-family:system-ui,sans-serif;color:#0B1F3A">
        <h2>Nuevo pedido #${num}</h2>
        <p>Total: <strong>$${total.toLocaleString('es-AR')}</strong></p>
        <p>Cliente: ${data.first_name} ${data.last_name} — ${data.phone}</p>
        <p>Medio de pago: ${{ transfer: 'Transferencia', mercadopago: 'Mercado Pago', cash: 'A coordinar (retiro)' }[data.payment_method]}</p>
        <p><a href="${process.env.NEXT_PUBLIC_SITE_URL || ''}/admin/pedidos/${num}"
              style="background:#0B1F3A;color:#fff;padding:10px 18px;border-radius:8px;text-decoration:none">
           Ver pedido</a></p>
      </div>`,
    });
  }

  return { ok: true, orderNumber: num };
}
