/**
 * La cuenta que muestra la tienda, contra los ejemplos que dio el dueño.
 * Los mismos casos se prueban contra la base en `pruebas/caja.sql.sh`.
 *
 *   npm run check:promo
 */
import assert from 'node:assert/strict';
import { cuentaCarrito, mensajePromo, type PromoVigente } from '../src/lib/promo.ts';

const promo: PromoVigente = { active: true, amount: 5000, min_qty: 2 };
const total = (...p: [number, number, boolean?][]) =>
  cuentaCarrito(p.map(([price, quantity, si = true]) => ({ price, quantity, promo: si })), promo).total;

assert.equal(total([60000, 1]), 60000, '1 ICON');
assert.equal(total([60000, 2]), 110000, '2 ICON');
assert.equal(total([60000, 1], [55000, 1]), 105000, 'ICON + kit');
assert.equal(total([55000, 2]), 100000, '2 kits');
assert.equal(total([70000, 1], [70000, 1]), 130000, 'Boca + River');
assert.equal(total([65000, 2]), 120000, '2 jugador');
assert.equal(total([60000, 3]), 165000, '3 ICON');
assert.equal(total([60000, 4]), 220000, '4 ICON');
assert.equal(total([60000, 1], [35000, 2, false]), 130000, 'la pelota no activa la promo');
assert.equal(total([60000, 2], [35000, 1, false]), 145000, 'la pelota no se descuenta');

const una = cuentaCarrito([{ price: 60000, quantity: 1, promo: true }], promo);
assert.equal(mensajePromo(una, promo), 'Agregá una prenda más y obtené $5.000 de descuento en cada una.');
const dos = cuentaCarrito([{ price: 60000, quantity: 2, promo: true }], promo);
assert.equal(mensajePromo(dos, promo), '¡Promoción aplicada! Ahorrás $10.000.');
assert.equal(cuentaCarrito([{ price: 60000, quantity: 3, promo: true }], { ...promo, active: false }).total, 180000);
console.log('Promo: 13 casos bien.');
