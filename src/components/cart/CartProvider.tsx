'use client';

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import type { CartItem } from '@/lib/types';
import { trackEvent } from '@/lib/analytics';
import { track } from '@/lib/traffic';
import { cuentaCarrito, type Cuenta, type PromoVigente } from '@/lib/promo';
import { estadoCarrito } from './actions';

const STORAGE_KEY = 'cdc_cart_v1';

interface CartContextValue {
  items: CartItem[];
  isOpen: boolean;
  count: number;
  /** Antes de la promo. */
  subtotal: number;
  promo: PromoVigente;
  cuenta: Cuenta;
  /** Qué cambió en el carrito desde la última vez (precio o stock), o null. */
  aviso: string | null;
  /** Vuelve a leer precios y stock de la base. */
  refrescar: () => Promise<void>;
  open: () => void;
  close: () => void;
  addItem: (item: CartItem) => void;
  removeItem: (variantId: string) => void;
  updateQuantity: (variantId: string, quantity: number) => void;
  clear: () => void;
}

const CartContext = createContext<CartContextValue | null>(null);

export function CartProvider({
  promo,
  children,
}: {
  promo: PromoVigente;
  children: React.ReactNode;
}) {
  const [items, setItems] = useState<CartItem[]>([]);
  const [isOpen, setIsOpen] = useState(false);
  const [hydrated, setHydrated] = useState(false);
  const [aviso, setAviso] = useState<string | null>(null);
  const itemsRef = useRef(items);
  itemsRef.current = items;

  useEffect(() => {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (raw) setItems(JSON.parse(raw));
    } catch {
      /* ignore */
    }
    setHydrated(true);
  }, []);

  useEffect(() => {
    if (!hydrated) return;
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(items));
    } catch {
      /* ignore */
    }
  }, [items, hydrated]);

  const refrescar = useCallback(async () => {
    const actuales = itemsRef.current;
    if (actuales.length === 0) return;
    const estado = await estadoCarrito(actuales.map((i) => i.variantId)).catch(() => null);
    if (!estado) return;
    const porId = new Map(estado.map((e) => [e.variantId, e]));
    const cambios: string[] = [];
    for (const i of actuales) {
      const e = porId.get(i.variantId);
      if (!e) cambios.push(`${i.name} ya no está disponible y salió del carrito.`);
      else if (e.price !== i.price) cambios.push(`Se actualizó el precio de ${e.name}.`);
      else if (i.quantity > e.maxStock) cambios.push(`De ${e.name} quedan ${e.maxStock}.`);
    }
    setItems((prev) =>
      prev.flatMap((i) => {
        const e = porId.get(i.variantId);
        // Lo que se agregó mientras se preguntaba no estaba en la consulta.
        if (!e) return actuales.some((a) => a.variantId === i.variantId) ? [] : [i];
        return [
          {
            ...i,
            name: e.name,
            price: e.price,
            promo: e.promo,
            maxStock: e.maxStock,
            quantity: Math.min(i.quantity, e.maxStock),
          },
        ];
      }),
    );
    setAviso(cambios.length ? cambios.join(' ') : null);
  }, []);

  // El carrito guardado puede tener precios viejos: se refresca al entrar.
  useEffect(() => {
    if (hydrated) void refrescar();
  }, [hydrated, refrescar]);

  const addItem = useCallback((item: CartItem) => {
    // El tope vale también para el primer alta, no solo al sumar sobre algo que
    // ya estaba: si no, entra cualquier cantidad y recién la corta el servidor
    // al confirmar el pedido, con un error al final de toda la compra.
    const cap = item.maxStock || 99;
    const clean = { ...item, quantity: Math.max(1, Math.min(item.quantity, cap)) };
    setItems((prev) => {
      const existing = prev.find((i) => i.variantId === clean.variantId);
      if (existing) {
        return prev.map((i) =>
          i.variantId === clean.variantId
            ? {
                ...i,
                quantity: Math.min(i.quantity + clean.quantity, cap),
              }
            : i,
        );
      }
      return [...prev, clean];
    });
    trackEvent('AddToCart', {
      content_name: clean.name,
      content_ids: [clean.productId],
      value: clean.price * clean.quantity,
      currency: 'ARS',
    });
    // Para el panel en vivo: qué agregó y por cuánto.
    track({
      kind: 'al_carrito',
      label: clean.name,
      value: clean.price * clean.quantity,
      stage: 'carrito',
    });
    setIsOpen(true);
  }, []);

  const removeItem = useCallback((variantId: string) => {
    setItems((prev) => prev.filter((i) => i.variantId !== variantId));
  }, []);

  const updateQuantity = useCallback((variantId: string, quantity: number) => {
    setItems((prev) =>
      prev
        .map((i) =>
          i.variantId === variantId
            ? { ...i, quantity: Math.max(0, Math.min(quantity, i.maxStock || 99)) }
            : i,
        )
        .filter((i) => i.quantity > 0),
    );
  }, []);

  const clear = useCallback(() => setItems([]), []);

  const value = useMemo<CartContextValue>(() => {
    const count = items.reduce((acc, i) => acc + i.quantity, 0);
    const cuenta = cuentaCarrito(items, promo);
    return {
      items,
      isOpen,
      count,
      subtotal: cuenta.subtotal,
      promo,
      cuenta,
      aviso,
      refrescar,
      open: () => {
        setIsOpen(true);
        void refrescar();
      },
      close: () => setIsOpen(false),
      addItem,
      removeItem,
      updateQuantity,
      clear,
    };
  }, [items, isOpen, promo, aviso, refrescar, addItem, removeItem, updateQuantity, clear]);

  return <CartContext.Provider value={value}>{children}</CartContext.Provider>;
}

export function useCart() {
  const ctx = useContext(CartContext);
  if (!ctx) throw new Error('useCart debe usarse dentro de CartProvider');
  return ctx;
}
