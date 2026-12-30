import { App } from './App';

// Es solo la cáscara, sin datos de nadie: así puede quedar guardada en el
// teléfono y abrir sin conexión. Los datos los pide la app con la sesión puesta.
export const dynamic = 'force-dynamic';

export default function VendedorPage() {
  return <App />;
}
