import { CommonModule } from '@angular/common';
import { Component, OnInit, computed, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatCardModule } from '@angular/material/card';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import { MatSelectModule } from '@angular/material/select';
import { MatTableModule } from '@angular/material/table';
import { InventoryService, Product } from '../data/inventory.service';
import { InventoryRepository } from '../data/inventory.repository';

@Component({
  selector: 'app-products',
  standalone: true,
  imports: [CommonModule, FormsModule, MatButtonModule, MatCardModule, MatFormFieldModule, MatInputModule, MatSelectModule, MatTableModule],
  templateUrl: './products.component.html',
  styleUrl: './products.component.scss'
})
export class ProductsComponent implements OnInit {
  readonly search = signal('');
  readonly formOpen = signal(false);
  readonly error = signal('');
  readonly loading = signal(true);
  readonly saving = signal(false);
  readonly editingSku = signal<string | null>(null);
  readonly columns = ['sku', 'producto', 'unidad', 'stock', 'estado', 'acciones'];
  readonly draft: Product = this.emptyProduct();
  readonly filtered = computed(() => {
    const query = this.search().trim().toLocaleLowerCase('es-MX');
    return this.inventory.products().filter(item => `${item.sku} ${item.producto} ${item.unidad}`.toLocaleLowerCase('es-MX').includes(query));
  });

  constructor(readonly inventory: InventoryService, private readonly repository: InventoryRepository) {}

  async ngOnInit(): Promise<void> {
    try {
      await this.inventory.loadAll();
    } catch (error) {
      this.error.set(this.errorMessage(error));
    } finally {
      this.loading.set(false);
    }
  }

  get activeCount(): number { return this.inventory.products().filter(item => item.activo !== false).length; }
  get totalUnits(): number { return this.inventory.products().filter(item => item.activo !== false).reduce((sum, item) => sum + this.inventory.stock(item), 0); }

  newProduct(): void {
    Object.assign(this.draft, this.emptyProduct());
    this.editingSku.set(null);
    this.error.set('');
    this.formOpen.set(true);
  }

  edit(product: Product): void {
    Object.assign(this.draft, product);
    this.editingSku.set(product.sku);
    this.error.set('');
    this.formOpen.set(true);
  }

  cancel(): void {
    this.formOpen.set(false);
    this.error.set('');
    this.editingSku.set(null);
    Object.assign(this.draft, this.emptyProduct());
  }

  async save(): Promise<void> {
    const sku = this.draft.sku.trim().toLocaleUpperCase('es-MX');
    const name = this.draft.producto.trim();
    const unit = this.draft.unidad.trim();
    if (!sku || !name || !unit) { this.error.set('Completa el SKU, nombre y unidad.'); return; }

    const quantities = [this.draft.norte, this.draft.centro, this.draft.sur].map(Number);
    if (quantities.some(value => !Number.isInteger(value) || value < 0)) { this.error.set('Las existencias deben ser enteros iguales o mayores a cero.'); return; }

    const oldSku = this.editingSku();
    if (this.inventory.products().some(item => item.sku.toLocaleUpperCase() === sku && item.sku !== oldSku)) { this.error.set('Ya existe un producto con ese SKU.'); return; }

    const previous = this.inventory.products().find(item => item.sku === oldSku);
    const value: Product = {
      ...this.draft,
      sku,
      producto: name,
      unidad: unit,
      norte: quantities[0],
      centro: quantities[1],
      sur: quantities[2],
      activo: previous?.activo ?? true
    };

    this.saving.set(true);
    this.error.set('');
    try {
      if (oldSku) {
        const saved = await this.repository.update(oldSku, value);
        this.inventory.products.update(items => items.map(item => item.sku === oldSku ? saved : item));
      } else {
        const saved = await this.repository.create(value);
        this.inventory.products.update(items => [...items, saved]);
      }
      this.cancel();
    } catch (error) {
      this.error.set(this.errorMessage(error));
    } finally {
      this.saving.set(false);
    }
  }

  async toggleActive(product: Product): Promise<void> {
    const active = product.activo === false;
    if (!window.confirm(`¿Quieres ${active ? 'activar' : 'dar de baja'} ${product.sku}?`)) return;

    this.saving.set(true);
    this.error.set('');
    try {
      const saved = await this.repository.setActive(product.sku, active);
      this.inventory.products.update(items => items.map(item => item.sku === product.sku ? saved : item));
    } catch (error) {
      this.error.set(this.errorMessage(error));
    } finally {
      this.saving.set(false);
    }
  }

  private emptyProduct(): Product {
    return { sku: '', producto: '', unidad: '', norte: 0, centro: 0, sur: 0, activo: true };
  }

  private errorMessage(error: unknown): string {
    return error instanceof Error ? error.message : 'No se pudo completar la operación en Supabase.';
  }
}
