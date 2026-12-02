import { Injectable } from '@angular/core';
import type { CompanyData, Dispatch, Location, Movement, Product, Telemetry } from './inventory.service';
import { SupabaseService } from './supabase.service';

const productColumns = 'sku,nombre,unidad_medida,norte,centro,sur,activo';

export interface InventorySnapshot {
  products: Product[];
  locations: Location[];
  dispatches: Dispatch[];
  movements: Movement[];
  telemetry: Telemetry[];
  company: CompanyData;
}

interface ProductRow {
  sku: string;
  nombre: string;
  unidad_medida: string;
  norte: number;
  centro: number;
  sur: number;
  activo: boolean;
}

@Injectable({ providedIn: 'root' })
export class InventoryRepository {
  constructor(private readonly supabase: SupabaseService) {}

  async loadAll(): Promise<InventorySnapshot> {
    const companyId = await this.companyId();
    const client = this.supabase.client;
    const [products, locations, dispatches, movements, telemetry, company] = await Promise.all([
      client.from(this.supabase.productTable).select(productColumns).eq('company_id', companyId).order('sku'),
      client.from('Ubicacion').select('codigo_posicion,zona,rack,nivel,estado').eq('company_id', companyId).order('codigo_posicion'),
      client.from('Despacho').select('codigo,orden,lote,sku,almacen,producto,ubicacion,estado').eq('company_id', companyId).order('codigo'),
      client.from('Movimiento').select('fecha,tarima,lote,evento,ubicacion,escaner').eq('company_id', companyId).order('fecha', { ascending: false }),
      client.from('Telemetria').select('escaner,tarima,bateria,evento,descripcion,fecha').eq('company_id', companyId).order('fecha', { ascending: false }),
      client.from('companies').select('name,rfc,correo,telefono,direccion').eq('id', companyId).single()
    ]);

    if (products.error) throw new Error(this.message(products.error.message));
    if (locations.error) throw new Error(this.message(locations.error.message));
    if (dispatches.error) throw new Error(this.message(dispatches.error.message));
    if (movements.error) throw new Error(this.message(movements.error.message));
    if (telemetry.error) throw new Error(this.message(telemetry.error.message));
    if (company.error) throw new Error(this.message(company.error.message));

    return {
      products: this.rows<ProductRow>(products.data, 'Productos').map(row => this.toProduct(row)),
      locations: this.rows<Record<string, unknown>>(locations.data, 'Ubicaciones').map(row => this.toLocation(row)),
      dispatches: this.rows<Record<string, unknown>>(dispatches.data, 'Despachos').map(row => this.toDispatch(row)),
      movements: this.rows<Movement>(movements.data, 'Movimientos'),
      telemetry: this.rows<Telemetry>(telemetry.data, 'Telemetría'),
      company: this.toCompany(company.data)
    };
  }

  async list(): Promise<Product[]> {
    const companyId = await this.companyId();
    const { data, error } = await this.supabase.client
      .from(this.supabase.productTable)
      .select(productColumns)
      .eq('company_id', companyId)
      .order('sku', { ascending: true });
    if (error) throw new Error(this.message(error.message));
    if (!Array.isArray(data)) throw new Error('Supabase devolvió una respuesta inválida para Productos.');
    return data.map(row => this.toProduct(this.parseRow(row)));
  }

  async create(product: Product): Promise<Product> {
    const companyId = await this.companyId();
    const { data, error } = await this.supabase.client
      .from(this.supabase.productTable)
      .insert({ ...this.toRow(product), company_id: companyId })
      .select(productColumns)
      .single();
    if (error) throw new Error(this.message(error.message));
    return this.toProduct(this.parseRow(data));
  }

  async update(sku: string, product: Product): Promise<Product> {
    const { data, error } = await this.supabase.client
      .from(this.supabase.productTable)
      .update(this.toRow(product))
      .eq('sku', sku)
      .select(productColumns)
      .maybeSingle();
    if (error) throw new Error(this.message(error.message));
    if (!data) throw new Error('No se encontró el producto para actualizar.');
    return this.toProduct(this.parseRow(data));
  }

  async setActive(sku: string, active: boolean): Promise<Product> {
    const { data, error } = await this.supabase.client
      .from(this.supabase.productTable)
      .update({ activo: active })
      .eq('sku', sku)
      .select(productColumns)
      .maybeSingle();
    if (error) throw new Error(this.message(error.message));
    if (!data) throw new Error('No se encontró el producto para actualizar.');
    return this.toProduct(this.parseRow(data));
  }

  async saveLocation(location: Location, originalCode: string | null): Promise<Location> {
    const companyId = await this.companyId();
    const row = {
      codigo_posicion: location.codigo,
      zona: location.zona,
      rack: location.rack,
      nivel: location.nivel,
      estado: location.estado
    };
    const request = originalCode
      ? this.supabase.client.from('Ubicacion').update(row).eq('codigo_posicion', originalCode)
      : this.supabase.client.from('Ubicacion').insert({ ...row, company_id: companyId });
    const { data, error } = await request.select('codigo_posicion,zona,rack,nivel,estado').single();
    if (error) throw new Error(this.message(error.message));
    return this.toLocation(data);
  }

  async deleteLocation(code: string): Promise<void> {
    const { data, error } = await this.supabase.client
      .from('Ubicacion')
      .delete()
      .eq('codigo_posicion', code)
      .select('codigo_posicion')
      .maybeSingle();
    if (error) throw new Error(this.message(error.message));
    if (!data) throw new Error('No se encontró la ubicación para eliminar.');
  }

  async confirmDispatch(code: string, date: string): Promise<void> {
    const { error } = await this.supabase.client.rpc('confirm_dispatch', { p_codigo: code, p_fecha: date });
    if (error) throw new Error(this.message(error.message));
  }

  async saveCompany(value: CompanyData): Promise<CompanyData> {
    const companyId = await this.companyId();
    const { data, error } = await this.supabase.client
      .from('companies')
      .update({ name: value.nombre, rfc: value.rfc, correo: value.correo, telefono: value.telefono, direccion: value.direccion })
      .eq('id', companyId)
      .select('name,rfc,correo,telefono,direccion')
      .single();
    if (error) throw new Error(this.message(error.message));
    return this.toCompany(data);
  }

  private async companyId(): Promise<string> {
    const { data: sessionData, error: sessionError } = await this.supabase.client.auth.getSession();
    if (sessionError) throw new Error(this.message(sessionError.message));
    const userId = sessionData.session?.user.id;
    if (!userId) throw new Error('Inicia sesión para consultar o guardar productos.');

    const { data, error } = await this.supabase.client
      .from('profiles')
      .select('company_id')
      .eq('user_id', userId)
      .maybeSingle();
    if (error) throw new Error(this.message(error.message));
    if (!data || typeof data.company_id !== 'string') throw new Error('La cuenta no tiene una empresa asignada en Supabase.');
    return data.company_id;
  }

  private parseRow(value: unknown): ProductRow {
    if (typeof value !== 'object' || value === null) throw new Error('Supabase devolvió un producto inválido.');
    const row = value as Record<string, unknown>;
    if (
      typeof row['sku'] !== 'string' ||
      typeof row['nombre'] !== 'string' ||
      typeof row['unidad_medida'] !== 'string' ||
      typeof row['norte'] !== 'number' ||
      typeof row['centro'] !== 'number' ||
      typeof row['sur'] !== 'number' ||
      typeof row['activo'] !== 'boolean'
    ) {
      throw new Error('Las columnas de public.Producto no coinciden con la migración requerida.');
    }

    return {
      sku: row['sku'],
      nombre: row['nombre'],
      unidad_medida: row['unidad_medida'],
      norte: row['norte'],
      centro: row['centro'],
      sur: row['sur'],
      activo: row['activo']
    };
  }

  private toRow(product: Product): ProductRow {
    return {
      sku: product.sku,
      nombre: product.producto,
      unidad_medida: product.unidad,
      norte: product.norte,
      centro: product.centro,
      sur: product.sur,
      activo: product.activo
    };
  }

  private toProduct(row: ProductRow): Product {
    return {
      sku: row.sku,
      producto: row.nombre,
      unidad: row.unidad_medida,
      norte: row.norte,
      centro: row.centro,
      sur: row.sur,
      activo: row.activo
    };
  }

  private toDispatch(row: Record<string, unknown>): Dispatch {
    return {
      codigo: String(row['codigo']),
      orden: String(row['orden']),
      lote: String(row['lote']),
      sku: typeof row['sku'] === 'string' ? row['sku'] : undefined,
      almacen: row['almacen'] === 'norte' || row['almacen'] === 'centro' || row['almacen'] === 'sur' ? row['almacen'] : undefined,
      producto: String(row['producto']),
      ubicacion: String(row['ubicacion']),
      estado: String(row['estado'])
    };
  }

  private toLocation(row: Record<string, unknown>): Location {
    return {
      codigo: String(row['codigo_posicion']),
      zona: String(row['zona']),
      rack: String(row['rack']),
      nivel: String(row['nivel']),
      estado: String(row['estado'])
    };
  }

  private toCompany(value: unknown): CompanyData {
    if (typeof value !== 'object' || value === null) throw new Error('Supabase devolvió información de empresa inválida.');
    const row = value as Record<string, unknown>;
    if (typeof row['name'] !== 'string') throw new Error('La empresa no tiene un nombre válido en Supabase.');
    return {
      nombre: row['name'],
      rfc: typeof row['rfc'] === 'string' ? row['rfc'] : '',
      correo: typeof row['correo'] === 'string' ? row['correo'] : '',
      telefono: typeof row['telefono'] === 'string' ? row['telefono'] : '',
      direccion: typeof row['direccion'] === 'string' ? row['direccion'] : ''
    };
  }

  private rows<T>(value: unknown, label: string): T[] {
    if (!Array.isArray(value)) throw new Error(`Supabase devolvió una respuesta inválida para ${label}.`);
    return value as T[];
  }

  private message(message: string): string {
    if (message.includes('row-level security')) return 'Supabase rechazó el acceso. Ejecuta la migración SQL y verifica la sesión de la empresa.';
    if (message.includes('does not exist') || message.includes('schema cache')) return 'Faltan tablas o columnas de la migración. Ejecuta la migración SQL de Supabase.';
    return message;
  }
}
