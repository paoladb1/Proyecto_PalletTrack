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

@Component({ 
  selector: 'app-dispatches', 
  standalone: true, 
  imports: [
    CommonModule, 
    FormsModule, 
    MatButtonModule, 
    MatCardModule,
    MatFormFieldModule, 
    MatInputModule, 
    MatSelectModule, 
    MatTableModule
  ], 
  templateUrl: './dispatches.component.html', 
  styleUrl: './dispatches.component.scss' 
})
export class DispatchesComponent {
  readonly order = signal(''); readonly status = signal('todos'); readonly code = signal(''); readonly message = signal(''); readonly saving = signal(false); readonly validatedCode = signal<string | null>(null);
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
    if (!code) { 
      this.message.set('Escribe o selecciona un código QR.'); 
      return; 
    }
    const item = this.inventory.dispatches().find(row => row.codigo.toLocaleUpperCase('es-MX') === code);
    if (!item) { 
      this.message.set(`No se encontró la tarima ${code}.`); 
      return; 
    }
    if (item.orden !== this.currentOrder()) { 
      this.message.set(`La tarima pertenece a la orden ${item.orden}.`); 
      return; 
    }
    if (item.estado !== 'Pendiente') { 
      this.message.set('La tarima ya fue despachada.'); 
      return; 
    }
    if (item.sku && item.almacen) {
      const product = this.inventory.products().find(row => row.sku === item.sku);
      if (!product || product.activo === false || !product.almacenes.includes(item.almacen) || Number(product.existencias[item.almacen] || 0) < 1) {
        this.message.set('No hay existencias disponibles para esta tarima.'); 
        return; 
      }
    }
    this.validatedCode.set(item.codigo); 
    this.message.set(`Tarima ${item.codigo} validada para la orden ${item.orden}.`);
  }
  async confirm(): Promise<void> {
    const item = this.validated;
    if (!item || item.estado !== 'Pendiente') { this.message.set('Valida una tarima pendiente antes de confirmar.'); return; }
    this.saving.set(true);
    this.message.set('');
    try {
      await this.inventory.confirmDispatch(item);
      this.code.set('');
      this.validatedCode.set(null);
      this.message.set('Embarque confirmado correctamente.');
    } catch (error) {
      this.message.set(error instanceof Error ? error.message : 'No se pudo confirmar el despacho en Supabase.');
    } finally {
      this.saving.set(false);
    }
  }
}
