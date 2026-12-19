import { inject, Injectable } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { firstValueFrom } from 'rxjs';
import { environment } from '../../environments/environment';

// Servicio del agente (kommo-agent). Usa el mismo token de sesión que el resto
// de la app (authInterceptor lo agrega a toda petición).

export type Feature = {
  key: string;
  name: string;
  description: string;
  enabled: boolean;
};

export type CategoriaConocimiento =
  | 'horario'
  | 'politica'
  | 'plataforma'
  | 'general';
export type TipoRegla = 'puede' | 'no_puede' | 'escalar';

export type Conocimiento = {
  id: number;
  categoria: CategoriaConocimiento;
  titulo: string;
  contenido: string;
  activo: boolean;
  orden: number;
};

export type PrecioProducto = { meses: number; precio: number | string };

export type Producto = {
  id: number;
  nombre: string;
  palabrasClave: string[];
  descripcion: string | null;
  moneda: string;
  usaReglasGenerales: boolean;
  reglasParticulares: string | null;
  activo: boolean;
  orden: number;
  precios: PrecioProducto[];
};

export type ProductoInput = Partial<
  Omit<Producto, 'id' | 'precios' | 'palabrasClave'>
> & { palabrasClave?: string[]; precios?: PrecioProducto[] };

export type Regla = {
  id: number;
  tipo: TipoRegla;
  descripcion: string;
  activo: boolean;
};

export type MetodoPago = {
  id: number;
  codigo: string;
  orden: number;
  palabrasClave: string[];
  mensaje: string;
  activo: boolean;
};

export type ConfigItem = { clave: string; valor: string };

@Injectable({ providedIn: 'root' })
export class AgentPanelService {
  private http = inject(HttpClient);
  private base = `${environment.agentApiUrl}/panel`;

  private get<T>(path: string) {
    return firstValueFrom(this.http.get<T>(`${this.base}${path}`));
  }
  private send<T>(
    method: 'post' | 'patch' | 'put' | 'delete',
    path: string,
    body: unknown = {},
  ): Promise<T> {
    const url = `${this.base}${path}`;
    switch (method) {
      case 'post':
        return firstValueFrom(this.http.post<T>(url, body));
      case 'patch':
        return firstValueFrom(this.http.patch<T>(url, body));
      case 'put':
        return firstValueFrom(this.http.put<T>(url, body));
      case 'delete':
        return firstValueFrom(this.http.delete<T>(url));
    }
  }

  // ── Módulos (encender / apagar) ──
  listFeatures() {
    return this.get<Feature[]>('/features');
  }
  setFeature(key: string, enabled: boolean) {
    return this.send<Feature>('patch', `/features/${key}`, { enabled });
  }

  // ── Configuración clave/valor ──
  listConfig() {
    return this.get<ConfigItem[]>('/agent-config');
  }
  saveConfig(clave: string, valor: string) {
    return this.send<ConfigItem>('put', `/agent-config/${clave}`, { valor });
  }

  // ── Reglas ──
  listRules() {
    return this.get<Regla[]>('/rules');
  }
  createRule(d: Pick<Regla, 'tipo' | 'descripcion'>) {
    return this.send<Regla>('post', '/rules', d);
  }
  updateRule(id: number, d: Partial<Regla>) {
    return this.send<Regla>('patch', `/rules/${id}`, d);
  }
  deleteRule(id: number) {
    return this.send('delete', `/rules/${id}`);
  }

  // ── Información del negocio ──
  listKnowledge() {
    return this.get<Conocimiento[]>('/knowledge');
  }
  createKnowledge(d: Partial<Conocimiento>) {
    return this.send<Conocimiento>('post', '/knowledge', d);
  }
  updateKnowledge(id: number, d: Partial<Conocimiento>) {
    return this.send<Conocimiento>('patch', `/knowledge/${id}`, d);
  }
  deleteKnowledge(id: number) {
    return this.send('delete', `/knowledge/${id}`);
  }

  // ── Métodos de pago (se envían tal cual) ──
  listPaymentMethods() {
    return this.get<MetodoPago[]>('/payment-methods');
  }
  createPaymentMethod(d: Partial<MetodoPago>) {
    return this.send<MetodoPago>('post', '/payment-methods', d);
  }
  updatePaymentMethod(id: number, d: Partial<MetodoPago>) {
    return this.send<MetodoPago>('patch', `/payment-methods/${id}`, d);
  }
  deletePaymentMethod(id: number) {
    return this.send('delete', `/payment-methods/${id}`);
  }

  // ── Catálogo (productos con precios por duración) ──
  listProducts() {
    return this.get<Producto[]>('/products');
  }
  createProduct(d: ProductoInput) {
    return this.send<Producto>('post', '/products', d);
  }
  updateProduct(id: number, d: ProductoInput) {
    return this.send<Producto>('patch', `/products/${id}`, d);
  }
  deleteProduct(id: number) {
    return this.send('delete', `/products/${id}`);
  }
}
