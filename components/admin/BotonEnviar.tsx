'use client';
// Botón de envío que pide confirmación y se queda en «pendiente» mientras el servidor trabaja.
import { useFormStatus } from 'react-dom';

export default function BotonEnviar({ children, pendiente, className, confirmar = '¿Publicar ahora la próxima prenda en las redes elegidas?' }: { children: React.ReactNode; pendiente: string; className?: string; confirmar?: string }) {
  const { pending } = useFormStatus();
  return (
    <button type="submit" className={className} disabled={pending} onClick={(e) => { if (confirmar && !confirm(confirmar)) e.preventDefault(); }}>
      {pending ? pendiente : children}
    </button>
  );
}
