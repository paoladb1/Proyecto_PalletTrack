import { Injectable, signal } from '@angular/core';

export interface Product { sku: string; producto: string; unidad: string; norte: number; centro: number; sur: number; activo: boolean; }
export interface Location { codigo: string; zona: string; rack: string; nivel: string; estado: string; }
export interface Dispatch { codigo: string; orden: string; lote: string; sku?: string; almacen?: 'norte' | 'centro' | 'sur'; producto: string; ubicacion: string; estado: string; }
export interface Movement { fecha: string; tarima: string; lote: string; evento: string; ubicacion: string; escaner: string; }
export interface Telemetry { escaner: string; tarima: string; bateria: number; evento: string; descripcion: string; fecha: string; }
export interface CompanyData { nombre: string; rfc: string; correo: string; telefono: string; direccion: string; }

const keys = { products: 'pallettrack.productos.v1', locations: 'pallettrack.ubicaciones.v1', dispatches: 'pallettrack.despachos.v1', movements: 'pallettrack.movimientos.v1', telemetry: 'pallettrack.telemetria.v1', company: 'datosEmpresa' };

@Injectable({ providedIn: 'root' })
export class InventoryService {
  readonly products = signal(this.load<Product[]>(keys.products, [
    { sku: 'PRO-001', producto: 'Tarima de madera', unidad: 'Pieza', norte: 60, centro: 40, sur: 20, activo: true },
    { sku: 'PRO-002', producto: 'Materia prima', unidad: 'Kilogramo', norte: 100, centro: 80, sur: 30, activo: true },
    { sku: 'PRO-003', producto: 'Empaque industrial', unidad: 'Paquete', norte: 0, centro: 0, sur: 0, activo: true },
  ]));
  readonly locations = signal(this.load<Location[]>(keys.locations, [
    { codigo: 'UBI-001', zona: 'Zona A', rack: 'Rack 01', nivel: 'Nivel 01', estado: 'Disponible' },
    { codigo: 'UBI-002', zona: 'Zona B', rack: 'Rack 03', nivel: 'Nivel 02', estado: 'Disponible' },
    { codigo: 'UBI-003', zona: 'Zona C', rack: 'Rack 04', nivel: 'Nivel 01', estado: 'Ocupado' },
  ]));
  readonly dispatches = signal(this.load<Dispatch[]>(keys.dispatches, [
    { codigo: 'PAL-2026-001', orden: 'PED-2026-018', lote: 'LOT-2026-05', sku: 'PRO-001', almacen: 'norte', producto: 'Tarima de madera', ubicacion: 'Almacén Norte / A-02', estado: 'Pendiente' },
    { codigo: 'PAL-2026-002', orden: 'PED-2026-018', lote: 'LOT-2026-06', sku: 'PRO-002', almacen: 'centro', producto: 'Materia prima', ubicacion: 'Almacén Centro / B-01', estado: 'Pendiente' },
    { codigo: 'PAL-2026-003', orden: 'PED-2026-019', lote: 'LOT-2026-05', sku: 'PRO-003', almacen: 'sur', producto: 'Empaque industrial', ubicacion: 'Almacén Sur / C-03', estado: 'Despachada' },
  ]));
  readonly movements = signal(this.load<Movement[]>(keys.movements, [
    { fecha: '2026-02-20T08:15:00', tarima: 'PAL-2026-001', lote: 'LOT-2026-05', evento: 'Recepción', ubicacion: 'Almacén Norte / A-02', escaner: 'SCANNER-01' },
    { fecha: '2026-02-20T10:30:00', tarima: 'PAL-2026-001', lote: 'LOT-2026-05', evento: 'Reubicación', ubicacion: 'Almacén Norte / Rack 04', escaner: 'SCANNER-01' },
    { fecha: '2026-02-21T09:10:00', tarima: 'PAL-2026-001', lote: 'LOT-2026-05', evento: 'Traslado', ubicacion: 'Almacén Centro / B-01', escaner: 'SCANNER-02' },
    { fecha: '2026-02-22T10:26:00', tarima: 'PAL-2026-003', lote: 'LOT-2026-05', evento: 'Recepción', ubicacion: 'Almacén Sur / C-03', escaner: 'SCANNER-01' },
    { fecha: '2026-02-23T11:40:00', tarima: 'PAL-2026-002', lote: 'LOT-2026-06', evento: 'Despacho', ubicacion: 'Almacén Centro / Andén 2', escaner: 'SCANNER-02' },
  ]));
  readonly telemetry = signal(this.load<Telemetry[]>(keys.telemetry, this.sampleTelemetry()));
  readonly company = signal(this.load<CompanyData>(keys.company, { nombre: '', rfc: '', correo: '', telefono: '', direccion: '' }));

  stock(product: Product): number { return Number(product.norte || 0) + Number(product.centro || 0) + Number(product.sur || 0); }
  saveProducts(): void { this.store(keys.products, this.products()); }
  saveLocations(): void { this.store(keys.locations, this.locations()); }
  saveDispatches(): void { this.store(keys.dispatches, this.dispatches()); }
  saveCompany(value: CompanyData): void { this.company.set(value); this.store(keys.company, value); }
  addMovement(value: Movement): void { this.movements.update(items => [value, ...items]); this.store(keys.movements, this.movements()); }
  addTelemetry(value: Telemetry): void { this.telemetry.update(items => [value, ...items]); this.store(keys.telemetry, this.telemetry()); }

  private load<T>(key: string, initial: T): T {
    try { const value = localStorage.getItem(key); return value ? JSON.parse(value) as T : this.persistInitial(key, initial); }
    catch { return initial; }
  }
  private persistInitial<T>(key: string, value: T): T { this.store(key, value); return value; }
  private store(key: string, value: unknown): void { try { localStorage.setItem(key, JSON.stringify(value)); } catch { /* El estado en memoria sigue disponible si el almacenamiento está bloqueado. */ } }
  private sampleTelemetry(): Telemetry[] {
    const now = Date.now();
    return [
      { escaner: 'SCANNER-01', tarima: 'PAL-2026-001', bateria: 90, evento: 'ESCANEO_REGISTRADO', descripcion: 'Recepción registrada correctamente.', fecha: new Date(now - 10 * 60000).toISOString() },
      { escaner: 'SCANNER-02', tarima: 'PAL-2026-002', bateria: 76, evento: 'BATERIA_BAJA', descripcion: 'El escáner requiere carga próximamente.', fecha: new Date(now - 45 * 60000).toISOString() },
      { escaner: 'SCANNER-01', tarima: 'PAL-2026-003', bateria: 88, evento: 'TARIMA_DANADA', descripcion: 'Empaque reportado como dañado.', fecha: new Date(now - 2 * 3600000).toISOString() },
    ];
  }
}
