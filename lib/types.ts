// Tipos de dominio (compartidos por servidor y cliente). Precios en CÉNTIMOS (enteros).

export type Category = { slug: string; name: string; image: string };

export type Product = {
  id: string;
  hidden?: boolean;   // oculto a mano en la tienda (botón Ocultar del panel)
  aliases?: string[]; // otros nombres con los que aparece en el Excel de la clienta (para no duplicar)
  slug: string;
  name: string;
  price: number;      // céntimos
  image: string;      // id de foto (placeholder Pexels) -> catálogo real
  stock: number;
  category: string;   // slug de categoría
  badge?: string;
  sku?: string;       // referencia FacturaScripts (llave de sincronización)
  updatedAt?: string; // última modificación del catálogo (web)
  createdAt?: string; // alta del producto (para «Novedades»: lo nuevo primero)
  stockFs?: number;   // último stock recibido de FacturaScripts (solo se aplica cuando cambia)
  sizes?: string[];   // tallas disponibles (vacío = talla única)
  colors?: string[];  // colores disponibles (vacío = sin elección de color)
  description?: string;                 // descripción comercial (ficha de producto)
  details?: string;                     // composición y cuidados
  images?: string[];                    // galería adicional (la principal es `image`)
  colorImages?: Record<string, string>; // foto por color: { "Rojo": "/media/xxx.webp" }
  colorGallery?: Record<string, string[]>; // fotos extra por color (encuadre, detalle…)
  variants?: Variant[];                 // stock por talla × color (si hay, `stock` = suma)
};

// Combinación talla × color con su propio stock y referencia (PEK-0973-01).
export type Variant = { size?: string; color?: string; stock: number; sku?: string };

export type BalanceMovement = { id: string; amount: number; reason: string; createdAt: string };

export type Customer = {
  id: string;
  name: string;
  email: string;
  balance: number;    // céntimos. + = saldo a favor, - = debe
  movements: BalanceMovement[];
  createdAt: string;
  passwordHash?: string;  // "scrypt$<salt>$<hash>" — ausente = cuenta invitado (creada por un pedido)
  // Una clienta que ya compró como invitada quiere crear su cuenta: se confirma por email
  pendingClaim?: { hash: string; token: string; exp: number; name?: string };
};

export type OrderItem = { productId: string; name: string; price: number; qty: number; size?: string; color?: string; variantSku?: string };

export type Order = {
  id: string;
  ref: string;
  customerId?: string;
  customerName?: string;
  items: OrderItem[];
  total: number;      // céntimos
  status: OrderStatus;
  createdAt: string;
  customerEmail?: string;  // para volcar el pedido a FacturaScripts
  facturaRef?: string;     // referencia del documento creado en FacturaScripts
  syncedAt?: string;       // cuándo se volcó a FacturaScripts (null = pendiente)
  stripeSessionId?: string; // id de la sesión de pago de Stripe (checkout online)
  delivery?: 'envio' | 'recogida'; // forma de entrega (sin el campo = envío a domicilio, como los pedidos antiguos)
  history?: { status: Order['status']; at: string; note?: string }[]; // historial (lo ve la clienta en el seguimiento)
  // Datos que llegan de Stripe al pagar
  phone?: string;
  shipping?: ShippingAddress;   // dirección de envío
  amountPaid?: number;          // céntimos cobrados (con envío y descuento)
  shippingCost?: number;        // céntimos
  discount?: number;            // céntimos descontados
  paidAt?: string;
  emails?: { confirmacion?: string; enviado?: string; tienda?: string; recuperacion?: string }; // cuándo se enviaron
  carrier?: string;             // empresa de transporte
  trackingNumber?: string;      // nº de seguimiento
  trackingUrl?: string;         // enlace de seguimiento
  notes?: string;               // notas internas (solo las ve la tienda)
  stockTaken?: boolean;         // si este pedido ya descontó stock
  pagoTienda?: boolean;         // reserva: se recoge y se paga en la tienda (sin Stripe)
  editedAt?: string;
};
export type OrderStatus = 'pendiente' | 'pagado' | 'preparando' | 'enviado' | 'entregado' | 'cancelado';
export const ORDER_STATUSES: OrderStatus[] = ['pendiente', 'pagado', 'preparando', 'enviado', 'entregado', 'cancelado'];
export const STATUS_LABEL: Record<OrderStatus, string> = { pendiente: 'Pendiente', pagado: 'Pagado', preparando: 'En preparación', enviado: 'Enviado', entregado: 'Entregado', cancelado: 'Cancelado' };
export type ShippingAddress = { name?: string; line1?: string; line2?: string; postalCode?: string; city?: string; state?: string; country?: string };

// Item de cesta en el cliente
export type CartItem = { id: string; name: string; price: number; image: string; qty: number; size?: string; color?: string };

export type DB = {
  categories: Category[];
  products: Product[];
  customers: Customer[];
  orders: Order[];
  lastOrderNumber: number;
  lastSkuNumber?: number;  // contador para SKU automáticos (EUR-0001…)
  catalogVersion?: number; // versión del catálogo cargado (lib/store.ts → migrateCatalog)
};
