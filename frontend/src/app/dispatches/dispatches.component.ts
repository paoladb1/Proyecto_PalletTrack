import { CommonModule } from '@angular/common';
import { Component, computed, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatCardModule } from '@angular/material/card';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import { MatSelectModule } from '@angular/material/select';
import { MatTableModule } from '@angular/material/table';
import { Dispatch, InventoryService } from '../data/inventory.service';

@Component({ selector: 'app-dispatches', standalone: true, imports: [CommonModule, FormsModule, MatButtonModule, MatCardModule, MatFormFieldModule, MatInputModule, MatSelectModule, MatTableModule], templateUrl: './dispatches.component.html', styleUrl: './dispatches.component.scss' })
export class DispatchesComponent {
  readonly order = signal(''); readonly status = signal('todos'); readonly code = signal(''); readonly message = signal(''); readonly validatedCode = signal<string | null>(null);
  readonly columns = ['codigo', 'lote', 'ubicacion', 'estado', 'acciones'];
  readonly orders = computed(() => [...new Set(this.inventory.dispatches().map(item => item.orden))]);
  readonly currentOrder = computed(() => this.order() || this.orders()[0] || '');
  readonly assigned = computed(() => this.inventory.dispatches().filter(item => item.orden === this.currentOrder()));
  readonly filtered = computed(() => this.assigned().filter(item => this.status() === 'todos' || item.estado === this.status()));
  constructor(readonly inventory: InventoryService) {}
  get pending(): number { return this.assigned().filter(item => item.estado === 'Pendiente').length; }
  get validated(): Dispatch | undefined { return this.inventory.dispatches().find(item => item.codigo === this.validatedCode()); }
  setOrder(value: string): void { this.order.set(value); this.validatedCode.set(null); this.code.set(''); this.message.set(''); }
  setCode(value: string): void { this.code.set(value); this.validatedCode.set(null); this.message.set(''); }
  select(code: string): void { this.setCode(code); this.validate(); }
  validate(): void {
    const code = this.code().trim().toLocaleUpperCase('es-MX'); this.validatedCode.set(null);
    if (!code) { this.message.set('Escribe o selecciona un código QR.'); return; }
    const item = this.inventory.dispatches().find(row => row.codigo.toLocaleUpperCase('es-MX') === code);
    if (!item) { this.message.set(`No se encontró la tarima ${code}.`); return; }
    if (item.orden !== this.currentOrder()) { this.message.set(`La tarima pertenece a la orden ${item.orden}.`); return; }
    if (item.estado !== 'Pendiente') { this.message.set('La tarima ya fue despachada.'); return; }
    if (item.sku && item.almacen) {
      const product = this.inventory.products().find(row => row.sku === item.sku);
      if (!product || product.activo === false || Number(product[item.almacen] || 0) < 1) { this.message.set('No hay existencias disponibles para esta tarima.'); return; }
    }
    this.validatedCode.set(item.codigo); this.message.set(`Tarima ${item.codigo} validada para la orden ${item.orden}.`);
  }
  confirm(): void {
    const item = this.validated;
    if (!item || item.estado !== 'Pendiente') { this.message.set('Valida una tarima pendiente antes de confirmar.'); return; }
    this.inventory.dispatches.update(rows => rows.map(row => row.codigo === item.codigo ? { ...row, estado: 'Despachada' } : row)); this.inventory.saveDispatches();
    if (item.sku && item.almacen) {
      this.inventory.products.update(rows => rows.map(row => row.sku === item.sku ? { ...row, [item.almacen!]: Number(row[item.almacen!] || 0) - 1 } : row)); this.inventory.saveProducts();
    }
    const fecha = new Date().toISOString();
    this.inventory.addMovement({ fecha, tarima: item.codigo, lote: item.lote, evento: 'Despacho', ubicacion: item.ubicacion, escaner: 'SCANNER-01' });
    this.inventory.addTelemetry({ fecha, escaner: 'SCANNER-01', tarima: item.codigo, bateria: 90, evento: 'DESPACHO_CONFIRMADO', descripcion: `Despacho confirmado para la orden ${item.orden}.` });
    this.code.set(''); this.validatedCode.set(null); this.message.set('Embarque confirmado correctamente.');
  }
}
