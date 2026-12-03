import { CommonModule } from '@angular/common';
import { Component, computed, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatCardModule } from '@angular/material/card';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import { MatSelectModule } from '@angular/material/select';
import { MatTableModule } from '@angular/material/table';
import { InventoryService } from '../data/inventory.service';

@Component({ selector: 'app-queries', standalone: true, imports: [CommonModule, FormsModule, MatButtonModule, MatCardModule, MatFormFieldModule, MatInputModule, MatSelectModule, MatTableModule], templateUrl: './queries.component.html', styleUrl: './queries.component.scss' })
export class QueriesComponent {
  readonly search = signal(''); readonly code = signal(''); readonly type = signal<'tarima' | 'lote'>('tarima'); readonly requested = signal(false);
  readonly movementColumns = ['fecha', 'tarima', 'lote', 'evento', 'ubicacion', 'escaner'];
  readonly warehouseNames = computed(() => {
    const seen = new Set<string>();
    return this.inventory.products().flatMap(item => item.almacenes).filter(name => {
      const key = name.toLocaleLowerCase('es-MX');
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    });
  });
  readonly stockColumns = computed(() => ['sku', 'producto', ...this.warehouseNames(), 'total', 'estado']);
  readonly results = computed(() => { const value = this.code().trim().toLocaleUpperCase('es-MX'); if (!value) return []; const key = this.type(); return this.inventory.movements().filter(item => item[key].toLocaleUpperCase('es-MX') === value); });
  readonly stockRows = computed(() => { const q = this.search().trim().toLocaleLowerCase('es-MX'); return this.inventory.products().filter(item => item.activo !== false && `${item.sku} ${item.producto}`.toLocaleLowerCase('es-MX').includes(q)); });
  constructor(readonly inventory: InventoryService) {}
  get summary(): string { const value = this.code().trim().toLocaleUpperCase('es-MX'); if (!this.requested() || !value) return 'Escribe un código para ver su recorrido.'; return this.results().length ? `${this.results().length} movimientos encontrados para ${value}.` : `No se encontraron movimientos para ${value}.`; }
  query(): void { this.requested.set(true); }
  formatDate(value: string): string { return new Intl.DateTimeFormat('es-MX', { dateStyle: 'short', timeStyle: 'short' }).format(new Date(value)); }
}
