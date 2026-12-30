// Tipos de dominio para Casaca de Cancha.

export type UserRole = 'owner' | 'admin' | 'operator' | 'viewer' | 'seller' | 'customer';
/** Los filtros del catálogo, iguales en la tienda y en la caja. */
export type FiltroComercial = 'jugador' | 'icon' | 'ninos' | 'pantalones' | 'pelotas';
export type PaymentMethod = 'transfer' | 'mercadopago' | 'cash' | 'other';
export type PaymentStatus =
  | 'pending_payment'
  | 'payment_review'
  | 'paid'
  | 'refunded'
  | 'rejected'
  | 'cancelled';
export type OrderStatus =
  | 'new'
  | 'preparing'
  | 'ready'
  | 'shipped'
  | 'delivered'
  | 'cancelled'
  | 'returned'
  | 'exchanged';
export type SalesChannel =
  | 'web'
  | 'whatsapp'
  | 'instagram'
  | 'facebook'
  | 'local'
  | 'referido'
  | 'familia'
  | 'otro';

export interface ProductImage {
  id: string;
  product_id: string;
  url: string;
  alt_text: string | null;
  sort_order: number;
  is_primary: boolean;
}

export interface ProductVariant {
  id: string;
  product_id: string;
  size: string | null;
  color: string | null;
  model: string | null;
  sku: string | null;
  stock_physical: number;
  stock_reserved: number;
  encargo_reserved: number;
  stock_minimum: number;
  variant_cost: number | null;
  variant_price: number | null;
  active: boolean;
  sort_order: number;
}

export interface Product {
  id: string;
  name: string;
  slug: string;
  short_description: string | null;
  description: string | null;
  price: number;
  compare_at_price: number | null;
  unit_cost: number;
  packaging_cost: number;
  category_id: string | null;
  material: string | null;
  fabric: string | null;
  care: string | null;
  badge: string | null;
  active: boolean;
  preorder: boolean;
  mystery_box: boolean;
  mystery_qty: number; // cantidad de camisetas que trae la Mystery Box
  featured: boolean;
  allow_backorder: boolean;
  hide_when_out_of_stock: boolean;
  sort_order: number;
  seo_title: string | null;
  seo_description: string | null;
  created_at: string;
  updated_at: string;
  /** De qué categoría sale el precio (`commercial_categories.key`). */
  commercial_category: string | null;
  /** Si suma para la promo por cantidad. Lo calcula la base. */
  promo_eligible: boolean;
  images?: ProductImage[];
  variants?: ProductVariant[];
}

export interface Collection {
  id: string;
  name: string;
  slug: string;
  description: string | null;
  image_url: string | null;
  active: boolean;
  sort_order: number;
}

export interface Category {
  id: string;
  name: string;
  slug: string;
  active: boolean;
  sort_order: number;
}

export interface FAQ {
  id: string;
  question: string;
  answer: string;
  active: boolean;
  sort_order: number;
}


export interface Order {
  /** Solo las ventas de la caja presencial tienen jornada. */
  jornada_id?: string | null;
  id: string;
  order_number: string;
  customer_id: string | null;
  subtotal: number;
  discount: number;
  shipping_cost: number;
  total: number;
  estimated_cost: number;
  payment_method: PaymentMethod;
  payment_status: PaymentStatus;
  order_status: OrderStatus;
  shipping_method: string | null;
  tracking_code: string | null; // código del correo (Correo Argentino, etc.)
  carrier: string | null;
  tracking_ref: string | null; // código de seguimiento público (alfanumérico aleatorio)
  delivery_status: string | null; // seguimiento: preparando | en_camino | entregado
  delivery_updated_at: string | null;
  channel: SalesChannel;
  customer_name: string | null;
  customer_phone: string | null;
  customer_email: string | null;
  province: string | null;
  city: string | null;
  address: string | null;
  postal_code: string | null;
  notes: string | null;
  internal_notes: string | null;
  created_at: string;
  updated_at: string;
  order_items?: OrderItem[];
}

export interface OrderItem {
  id: string;
  order_id: string;
  product_id: string | null;
  variant_id: string | null;
  product_name: string | null;
  size: string | null;
  quantity: number;
  unit_price: number;
  unit_cost: number;
  discount: number;
  subtotal: number;
}

// Encargo a pedido que arma el cliente desde la web (para cotizar y evaluar).
export interface EncargoRequestItem {
  product: string;
  size: string | null;
  quantity: number;
}

export type EncargoRequestStatus = 'pendiente' | 'aprobado' | 'rechazado';

export interface EncargoRequest {
  id: string;
  request_number: string;
  customer_name: string;
  customer_phone: string;
  customer_email: string | null;
  dni: string | null;
  delivery_method: 'envio' | 'retiro';
  province: string | null;
  city: string | null;
  address: string | null;
  postal_code: string | null;
  items: EncargoRequestItem[];
  total_qty: number;
  notes: string | null;
  status: EncargoRequestStatus;
  quote_amount: number | null;
  deposit_amount: number | null;
  estimated_days: number;
  reject_reason: string | null;
  created_at: string;
  updated_at: string;
}

// --- Configuración del sitio (store_settings) ---
export interface AnnouncementBarSettings {
  active: boolean;
  messages: { text: string; active: boolean }[];
}

export interface HeroSettings {
  active: boolean;
  title: string;
  subtitle: string;
  cta_text: string;
  cta_link: string;
  secondary_text: string;
  image_desktop: string;
  image_mobile: string;
  align: 'left' | 'center';
}

export interface TransferSettings {
  active: boolean;
  alias: string;
  cbu: string;
  holder: string;
  bank: string;
  cuit: string;
  text: string;
  instructions: string;
}

export interface MercadoPagoSettings {
  active: boolean;
  link: string;
  checkout_pro_active: boolean;
}

export interface WhatsAppSettings {
  active: boolean;
  number: string;
  default_message: string;
}

export interface ShippingSettings {
  national_active: boolean;
  pickup_active: boolean;
  pickup_text: string;
  coordinate_text: string;
  flat_rate: number;
  free_from: number;
  text: string;
  mdp_text?: string;
  nacional_note?: string;
}

/** Configuración del calculador de envío (costo por distancia en MdP + tarifa nacional). */
export interface ShippingCalcSettings {
  mdp_charge: boolean; // si false, MdP sigue gratis
  origin_lat: number; // casa del dueño (origen de reparto)
  origin_lng: number;
  origin_label: string;
  fuel_price: number; // $ por litro de nafta
  fuel_consumption: number; // litros por 100 km
  round_trip: boolean; // cobrar ida y vuelta (x2)
  road_factor: number; // solo de respaldo: estima km de calle si el ruteador no contesta
  mdp_free_km: number; // dentro de este radio (km EN AUTO) el envío es gratis
  mdp_min: number; // costo mínimo en MdP
  mdp_round: number; // redondeo (ej 500)
  mdp_fallback: number; // costo si no se puede geolocalizar ni elige zona
  zones: string; // "Nombre|costo" por línea (respaldo manual)
  national_base: number; // base Correo Argentino
  extra_ba: number; // extra Buenos Aires
  extra_centro: number; // Córdoba, Santa Fe, Entre Ríos, La Pampa
  extra_cuyo_noa_nea: number; // Cuyo + NOA + NEA
  extra_patagonia: number; // Patagonia
}

// Item del carrito (cliente).
export interface CartItem {
  productId: string;
  variantId: string;
  slug: string;
  name: string;
  size: string;
  price: number;
  image: string | null;
  quantity: number;
  maxStock: number;
  /** Si suma para la promo por cantidad. Lo refresca el servidor. */
  promo?: boolean;
  /** Preventa: se paga la seña (50%) ahora, el resto al recibir. */
  preorder?: boolean;
  /** Aclaración del cliente (ej: preferencias/exclusiones de una Mystery Box). */
  note?: string;
}
