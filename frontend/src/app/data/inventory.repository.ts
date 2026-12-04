import { Injectable } from '@angular/core';
import type { CompanyData, Dispatch, Location, Movement, Product, Telemetry, Warehouse } from './inventory.service';
import { SupabaseService } from './supabase.service';

export interface InventorySnapshot {
  products: Product[];
  warehouses: Warehouse[];
  locations: Location[];
  dispatches: Dispatch[];
  movements: Movement[];
  telemetry: Telemetry[];
  company: CompanyData;
}

export interface MongoConsultasSyncResult {
  products: number;
  movements: number;
  syncedAt: string;
}

export interface ProductTransferResult {
  product: Product;
  mongoSynced: boolean;
  transferId: string;
  message?: string;
}

@Injectable({ providedIn: 'root' })
export class InventoryRepository {
  constructor(private readonly supabase: SupabaseService) {}

  loadAll(): Promise<InventorySnapshot> {
    return this.request<InventorySnapshot>('/api/inventory');
  }

  list(): Promise<Product[]> {
    return this.request<Product[]>('/api/products');
  }

  create(product: Product): Promise<Product> {
    return this.request<Product>('/api/products', { method: 'POST', body: JSON.stringify(product) });
  }

  update(sku: string, product: Product): Promise<Product> {
    return this.request<Product>(`/api/products/${encodeURIComponent(sku)}`, { method: 'PUT', body: JSON.stringify(product) });
  }

  setActive(sku: string, active: boolean): Promise<Product> {
    return this.request<Product>(`/api/products/${encodeURIComponent(sku)}`, { method: 'PATCH', body: JSON.stringify({ activo: active }) });
  }

  transferProduct(sku: string, value: { transferId: string; almacenOrigen: string; almacenDestino: string; cantidad: number }): Promise<ProductTransferResult> {
    return this.request<ProductTransferResult>(`/api/products/${encodeURIComponent(sku)}/transfer`, { method: 'POST', body: JSON.stringify(value) });
  }

  createWarehouse(nombre: string): Promise<Warehouse> {
    return this.request<Warehouse>('/api/warehouses', { method: 'POST', body: JSON.stringify({ nombre }) });
  }

  async deleteWarehouse(id: string): Promise<void> {
    await this.request<void>(`/api/warehouses/${encodeURIComponent(id)}`, { method: 'DELETE' });
  }

  saveLocation(location: Location, originalCode: string | null): Promise<Location> {
    return originalCode
      ? this.request<Location>(`/api/locations/${encodeURIComponent(originalCode)}`, { method: 'PUT', body: JSON.stringify(location) })
      : this.request<Location>('/api/locations', { method: 'POST', body: JSON.stringify(location) });
  }

  async deleteLocation(code: string): Promise<void> {
    await this.request<void>(`/api/locations/${encodeURIComponent(code)}`, { method: 'DELETE' });
  }

  async confirmDispatch(code: string, date: string): Promise<void> {
    await this.request<void>(`/api/dispatches/${encodeURIComponent(code)}/confirm`, { method: 'POST', body: JSON.stringify({ fecha: date }) });
  }

  saveCompany(value: CompanyData): Promise<CompanyData> {
    return this.request<CompanyData>('/api/company', { method: 'PUT', body: JSON.stringify(value) });
  }

  syncMongoConsultas(): Promise<MongoConsultasSyncResult> {
    return this.request<MongoConsultasSyncResult>('/api/mongo/consultas/sync', { method: 'POST', body: '{}' });
  }

  async logMongoQuery(value: { type: 'tarima' | 'lote' | 'stock'; term: string; resultCount: number }): Promise<void> {
    await this.request<void>('/api/mongo/consultas/searches', { method: 'POST', body: JSON.stringify(value) });
  }

  private async request<T>(url: string, options: RequestInit = {}): Promise<T> {
    const { data, error } = await this.supabase.client.auth.getSession();
    if (error) throw new Error(error.message);
    const token = data.session?.access_token;
    const userId = data.session?.user.id;
    if (!token) throw new Error('Inicia sesión para consultar o guardar datos.');

    const send = (accessToken: string) => fetch(url, {
      ...options,
      signal: options.signal ?? AbortSignal.timeout(15000),
      headers: {
        ...(options.body ? { 'Content-Type': 'application/json' } : {}),
        Authorization: `Bearer ${accessToken}`,
        ...options.headers
      }
    });
    let response: Response;
    try {
      response = await send(token);
    } catch (error) {
      if (error instanceof DOMException && error.name === 'TimeoutError') {
        throw new Error('La API tardó más de 15 segundos. Revisa la conexión con Supabase e inténtalo de nuevo.');
      }
      throw error;
    }
    if (response.status === 401) {
      let refreshTimer: ReturnType<typeof setTimeout> | undefined;
      const refreshPromise = this.supabase.client.auth.refreshSession();
      let refreshResult: Awaited<typeof refreshPromise>;
      try {
        refreshResult = await Promise.race([
          refreshPromise,
          new Promise<never>((_, reject) => {
            refreshTimer = setTimeout(() => reject(new Error('La renovación de sesión tardó demasiado. Inicia sesión nuevamente.')), 8000);
          })
        ]);
      } finally {
        if (refreshTimer) clearTimeout(refreshTimer);
      }
      const { data: refreshed, error: refreshError } = refreshResult;
      if (refreshError || !refreshed.session?.access_token || refreshed.session.user.id !== userId) {
        throw new Error('La sesión expiró. Cierra sesión y vuelve a iniciar sesión.');
      }
      try {
        response = await send(refreshed.session.access_token);
      } catch (error) {
        if (error instanceof DOMException && error.name === 'TimeoutError') {
          throw new Error('La API tardó más de 15 segundos. Revisa la conexión con Supabase e inténtalo de nuevo.');
        }
        throw error;
      }
      if (response.status === 401) throw new Error('La sesión sigue siendo rechazada por la API. Cierra sesión y vuelve a iniciar sesión.');
    }
    const { data: latestSession, error: sessionError } = await this.supabase.client.auth.getSession();
    if (sessionError) throw new Error(sessionError.message);
    if (latestSession.session?.user.id !== userId) throw new Error('La sesión cambió; vuelve a intentar la operación.');
    if (response.status === 204) return undefined as T;
    const result = await response.json().catch(() => ({})) as { message?: string } & T;
    if (!response.ok) throw new Error(result.message || `La API devolvió HTTP ${response.status}.`);
    return result;
  }
}
