import { Injectable, signal } from '@angular/core';
import { InventoryRepository } from './inventory.repository';

export interface Product { sku: string; producto: string; unidad: string; almacenes: string[]; existencias: Record<string, number>; activo: boolean; }
export interface Warehouse { id: string; nombre: string; }
export interface Location { codigo: string; almacenId: string; zona: string; rack: string; nivel: string; estado: string; }
export interface Dispatch { codigo: string; orden: string; lote: string; sku?: string; almacen?: string; producto: string; ubicacion: string; estado: string; }
export interface Movement { fecha: string; tarima: string; lote: string; evento: string; ubicacion: string; escaner: string; }
export interface Telemetry { escaner: string; tarima: string; bateria: number; evento: string; descripcion: string; fecha: string; }
export interface CompanyData { nombre: string; rfc: string; correo: string; telefono: string; direccion: string; }

@Injectable({ providedIn: 'root' })
export class InventoryService {
  readonly products = signal<Product[]>([]);
  readonly warehouses = signal<Warehouse[]>([]);
  readonly locations = signal<Location[]>([]);
  readonly dispatches = signal<Dispatch[]>([]);
  readonly movements = signal<Movement[]>([]);
  readonly telemetry = signal<Telemetry[]>([]);
  readonly company = signal<CompanyData>({ nombre: '', rfc: '', correo: '', telefono: '', direccion: '' });
  private loaded = false;
  private loading: Promise<void> | null = null;
  private generation = 0;

  constructor(private readonly repository: InventoryRepository) {}

  loadAll(): Promise<void> {
    if (this.loaded) return Promise.resolve();
    if (this.loading) return this.loading;
    const generation = this.generation;
    this.loading = this.repository.loadAll().then(snapshot => {
      if (generation !== this.generation) return;
      this.products.set(snapshot.products);
      this.warehouses.set(snapshot.warehouses ?? []);
      this.locations.set(snapshot.locations);
      this.dispatches.set(snapshot.dispatches);
      this.movements.set(snapshot.movements);
      this.telemetry.set(snapshot.telemetry);
      this.company.set(snapshot.company);
      this.loaded = true;
    }).finally(() => {
      if (generation === this.generation) this.loading = null;
    });
    return this.loading;
  }

  clear(): void {
    this.generation++;
    this.loaded = false;
    this.loading = null;
    this.products.set([]);
    this.warehouses.set([]);
    this.locations.set([]);
    this.dispatches.set([]);
    this.movements.set([]);
    this.telemetry.set([]);
    this.company.set({ nombre: '', rfc: '', correo: '', telefono: '', direccion: '' });
  }

  stock(product: Product): number {
    return product.almacenes.reduce((sum, name) => sum + (product.existencias[name] ?? 0), 0);
  }

  async saveLocation(location: Location, originalCode: string | null): Promise<void> {
    const saved = await this.repository.saveLocation(location, originalCode);
    this.locations.update(items => originalCode
      ? items.map(item => item.codigo === originalCode ? saved : item)
      : [...items, saved]);
  }

  async saveWarehouse(name: string): Promise<Warehouse> {
    const warehouse = await this.repository.createWarehouse(name);
    this.warehouses.update(items => [...items, warehouse]);
    return warehouse;
  }

  async deleteWarehouse(id: string): Promise<void> {
    await this.repository.deleteWarehouse(id);
    this.warehouses.update(items => items.filter(item => item.id !== id));
  }

  async deleteLocation(code: string): Promise<void> {
    await this.repository.deleteLocation(code);
    this.locations.update(items => items.filter(item => item.codigo !== code));
  }

  async confirmDispatch(dispatch: Dispatch): Promise<void> {
    const date = new Date().toISOString();
    await this.repository.confirmDispatch(dispatch.codigo, date);
    this.dispatches.update(items => items.map(item => item.codigo === dispatch.codigo ? { ...item, estado: 'Despachada' } : item));
    if (dispatch.sku && dispatch.almacen) {
      this.products.update(items => items.map(item => item.sku === dispatch.sku
        ? { ...item, existencias: { ...item.existencias, [dispatch.almacen!]: item.existencias[dispatch.almacen!] - 1 } }
        : item));
    }
    this.movements.update(items => [{
      fecha: date,
      tarima: dispatch.codigo,
      lote: dispatch.lote,
      evento: 'Despacho',
      ubicacion: dispatch.ubicacion,
      escaner: 'SCANNER-01'
    }, ...items]);
    this.telemetry.update(items => [{
      fecha: date,
      escaner: 'SCANNER-01',
      tarima: dispatch.codigo,
      bateria: 90,
      evento: 'DESPACHO_CONFIRMADO',
      descripcion: `Despacho confirmado para la orden ${dispatch.orden}.`
    }, ...items]);
  }

  async saveCompany(value: CompanyData): Promise<void> {
    const saved = await this.repository.saveCompany(value);
    this.company.set(saved);
  }
}
