import { CommonModule } from '@angular/common';
import { Component, OnInit, computed, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatCardModule } from '@angular/material/card';
import { MatTableModule } from '@angular/material/table';
import { InventoryService } from '../data/inventory.service';
import { InventoryRepository } from '../data/inventory.repository';

@Component({ selector: 'app-queries', standalone: true, imports: [CommonModule, FormsModule, MatButtonModule, MatCardModule, MatTableModule], templateUrl: './queries.component.html', styleUrl: './queries.component.scss' })
export class QueriesComponent implements OnInit {
  readonly search = signal(''); readonly code = signal(''); readonly type = signal<'tarima' | 'lote'>('tarima'); readonly requested = signal(false);
  readonly mongoStatus = signal<'checking' | 'connected' | 'unavailable'>('checking');
  readonly mongoSyncMessage = signal('');
  readonly movementColumns = [
    'fecha', 
    'tarima', 
    'lote', 
    'evento', 
    'ubicacion', 
    'escaner'
  ];
  private lastStockSearch = '';
  readonly warehouseNames = computed(() => {
    const seen = new Set<string>();
    return this.inventory.products().flatMap(item => item.almacenes).filter(name => {
      const key = name.toLocaleLowerCase('es-MX');
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    });
  });
  readonly stockColumns = computed(() => [
    'sku', 
    'producto', 
    ...this.warehouseNames(), 
    'total', 'estado'
  ]);
  readonly results = computed(() => { 
    const value = this.code().trim().toLocaleUpperCase('es-MX'); if (!value) return []; 
    const key = this.type(); 
    return this.inventory.movements().filter(item => item[key].toLocaleUpperCase('es-MX') === value); 
  });
  readonly stockRows = computed(() => { 
    const q = this.search().trim().toLocaleLowerCase('es-MX'); 
    return this.inventory.products().filter(item => item.activo !== false && `${item.sku} ${item.producto}`.toLocaleLowerCase('es-MX').includes(q)); 
  });

  constructor(readonly inventory: InventoryService, private readonly repository: InventoryRepository) {}
  ngOnInit(): void { void this.syncMongoSnapshot(); }
  get summary(): string { const value = this.code().trim().toLocaleUpperCase('es-MX'); 
    if (!this.requested() || !value) return 'Escribe un código para ver su recorrido.'; 
    return this.results().length ? `${this.results().length} movimientos encontrados para ${value}.` : `No se encontraron movimientos para ${value}.`; 
  }
  
  query(): void {
    this.requested.set(true);
    if (this.mongoStatus() === 'connected') void this.saveMongoSearch(this.type(), this.code().trim(), this.results().length);
  }
  logStockSearch(): void {
    const term = this.search().trim();
    const normalized = term.toLocaleLowerCase('es-MX');
    if (!term || normalized === this.lastStockSearch || this.mongoStatus() !== 'connected') return;
    this.lastStockSearch = normalized;
    void this.saveMongoSearch('stock', term, this.stockRows().length);
  }
  formatDate(value: string): string { return new Intl.DateTimeFormat('es-MX', { dateStyle: 'short', timeStyle: 'short' }).format(new Date(value)); }

  private async syncMongoSnapshot(): Promise<void> {
    this.mongoStatus.set('checking');
    try {
      const result = await this.repository.syncMongoConsultas();
      this.mongoStatus.set('connected');
      this.mongoSyncMessage.set(`MongoDB actualizada: ${result.products} productos y ${result.movements} movimientos.`);
    } catch (error) {
      const detail = error instanceof Error ? error.message : 'Error desconocido.';
      this.mongoStatus.set('unavailable');
      this.mongoSyncMessage.set(`MongoDB no está disponible: ${detail} Las consultas siguen funcionando desde Supabase.`);
    }
  }

  retryMongo(): void { void this.syncMongoSnapshot(); }

  private async saveMongoSearch(type: 'tarima' | 'lote' | 'stock', term: string, resultCount: number): Promise<void> {
    try {
      await this.repository.logMongoQuery({ type, term, resultCount });
    } catch (error) {
      const detail = error instanceof Error ? error.message : 'Error desconocido.';
      this.mongoStatus.set('unavailable');
      this.mongoSyncMessage.set(`MongoDB no está disponible: ${detail} Las consultas siguen funcionando desde Supabase.`);
    }
  }
}
