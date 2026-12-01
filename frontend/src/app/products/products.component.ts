import { CommonModule } from '@angular/common';
import { Component, computed, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatCardModule } from '@angular/material/card';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import { MatTableModule } from '@angular/material/table';
import { InventoryService, Product } from '../data/inventory.service';

@Component({ selector: 'app-products', standalone: true, imports: [CommonModule, FormsModule, MatButtonModule, MatCardModule, MatFormFieldModule, MatInputModule, MatTableModule], templateUrl: './products.component.html', styleUrl: './products.component.scss' })
export class ProductsComponent {
  readonly search = signal(''); readonly formOpen = signal(false); readonly error = signal(''); readonly editingSku = signal<string | null>(null);
  readonly columns = ['sku', 'producto', 'unidad', 'stock', 'estado', 'acciones'];
  readonly draft: Product = this.emptyProduct();
  readonly filtered = computed(() => { const q = this.search().trim().toLocaleLowerCase('es-MX'); return this.inventory.products().filter(item => `${item.sku} ${item.producto} ${item.unidad}`.toLocaleLowerCase('es-MX').includes(q)); });
  constructor(readonly inventory: InventoryService) {}
  get activeCount(): number { return this.inventory.products().filter(item => item.activo !== false).length; }
  get totalUnits(): number { return this.inventory.products().filter(item => item.activo !== false).reduce((sum, item) => sum + this.inventory.stock(item), 0); }
  newProduct(): void { Object.assign(this.draft, this.emptyProduct()); this.editingSku.set(null); this.error.set(''); this.formOpen.set(true); }
  edit(product: Product): void { Object.assign(this.draft, product); this.editingSku.set(product.sku); this.error.set(''); this.formOpen.set(true); }
  cancel(): void { this.formOpen.set(false); this.error.set(''); this.editingSku.set(null); Object.assign(this.draft, this.emptyProduct()); }
  save(): void {
    const sku = this.draft.sku.trim().toLocaleUpperCase('es-MX'); const name = this.draft.producto.trim(); const unit = this.draft.unidad.trim();
    if (!sku || !name || !unit) { this.error.set('Completa el SKU, nombre y unidad.'); return; }
    const quantities = [this.draft.norte, this.draft.centro, this.draft.sur].map(Number);
    if (quantities.some(value => !Number.isInteger(value) || value < 0)) { this.error.set('Las existencias deben ser enteros iguales o mayores a cero.'); return; }
    const oldSku = this.editingSku();
    if (this.inventory.products().some(item => item.sku.toLocaleUpperCase() === sku && item.sku !== oldSku)) { this.error.set('Ya existe un producto con ese SKU.'); return; }
    const previous = this.inventory.products().find(item => item.sku === oldSku);
    const value: Product = { ...this.draft, sku, producto: name, unidad: unit, norte: quantities[0], centro: quantities[1], sur: quantities[2], activo: previous?.activo ?? true };
    this.inventory.products.update(items => oldSku ? items.map(item => item.sku === oldSku ? value : item) : [...items, value]);
    this.inventory.saveProducts(); this.cancel();
  }
  toggleActive(product: Product): void {
    const active = product.activo === false;
    if (!window.confirm(`¿Quieres ${active ? 'activar' : 'dar de baja'} ${product.sku}?`)) return;
    this.inventory.products.update(items => items.map(item => item.sku === product.sku ? { ...item, activo: active } : item)); this.inventory.saveProducts();
  }
  private emptyProduct(): Product { return { sku: '', producto: '', unidad: 'Pieza', norte: 0, centro: 0, sur: 0, activo: true }; }
}
